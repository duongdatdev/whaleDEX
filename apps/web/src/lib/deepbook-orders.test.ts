import { Account, Order, OrderType, testnetPackageIds } from '@mysten/deepbook-v3';
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { describe, expect, it, vi } from 'vitest';
import { getMarket, MARKET, MARKETS, type MarketDefinition } from './deepbook';
import {
  buildAccountAction,
  prepareAccountAction,
  readTradingAccount,
  validateLimitOrder,
  buildLimitOrder,
  prepareLimitOrder,
  readOpenOrders,
  buildCancelOrder,
  prepareCancelOrder,
  protectedMarketPrice,
  getTradingCoins,
  priceDecimals,
} from './deepbook-orders';

const owner = `0x${'1'.repeat(64)}`;
const manager = `0x${'2'.repeat(64)}`;

it('rounds protected prices inward and encodes IOC on both sides', () => {
  expect(protectedMarketPrice(1000000n, 3000n, 50, 'buy')).toBe(1005000n);
  expect(protectedMarketPrice(1000000n, 3000n, 50, 'sell')).toBe(996000n);
  expect(() => protectedMarketPrice(0n, 1000n, 50, 'buy')).toThrow();
  const client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: 'https://fullnode.testnet.sui.io',
  });
  for (const side of ['buy', 'sell'] as const) {
    const tx = buildLimitOrder(client, {
      side,
      owner,
      manager,
      price: 1000000n,
      quantity: 1000000000n,
      immediate: true,
      postOnly: false,
      expiration: 1900000000000,
      clientOrderId: '123',
    }).getData();
    const call = tx.commands.find(
      (command) => command.MoveCall?.function === 'place_limit_order',
    )?.MoveCall;
    const type = call?.arguments[4];
    expect(type?.$kind === 'Input' && tx.inputs[type.Input]?.Pure?.bytes).toBe(
      bcs.U8.serialize(OrderType.IMMEDIATE_OR_CANCEL).toBase64(),
    );
  }
});

describe('open order management', () => {
  const id = ((1n << 127n) | (1001000n << 64n) | 9007199254740993n).toString();
  const order = {
    balance_manager_id: manager,
    order_id: id,
    client_order_id: '123',
    quantity: '9007199254740993',
    filled_quantity: '1000000000',
    fee_is_deep: true,
    order_deep_price: { asset_is_base: true, deep_per_asset: '1' },
    epoch: '1',
    status: 0,
    expire_timestamp: '1900000000000',
  };
  it('reads side, price and partial fills from exact on-chain integers', async () => {
    const { client, simulate, registry, ownership } = fixture();
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(ownership)
      .mockResolvedValueOnce(result([[{ bcs: bcs.vector(Order).serialize([order]).toBytes() }]]));
    const snapshot = await readOpenOrders(client, owner, manager);
    expect(snapshot.orders[0]).toMatchObject({
      id,
      side: 'sell',
      price: 1001000n,
      quantity: 9007199254740993n,
      filled: 1000000000n,
      remaining: 9007198254740993n,
    });
  });
  it('rejects an order belonging to another manager', async () => {
    const { client, simulate, registry, ownership } = fixture();
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(ownership)
      .mockResolvedValueOnce(
        result([
          [
            {
              bcs: bcs
                .vector(Order)
                .serialize([{ ...order, balance_manager_id: owner }])
                .toBytes(),
            },
          ],
        ]),
      );
    await expect(readOpenOrders(client, owner, manager)).rejects.toThrow(
      'không thuộc BalanceManager',
    );
  });
  it('does not prepare a cancel after the order disappears', async () => {
    const { client, simulate, registry, ownership } = fixture();
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(ownership)
      .mockResolvedValueOnce(result([[{ bcs: bcs.vector(Order).serialize([]).toBytes() }]]));
    await expect(prepareCancelOrder(client, owner, manager, id)).rejects.toThrow(
      'Lệnh đã khớp, đã hủy',
    );
  });
  it('cancels the exact u128 ID and settles back to the manager', () => {
    const { client } = fixture();
    const data = buildCancelOrder(client, owner, manager, id).getData();
    const call = data.commands.find((c) => c.MoveCall?.function === 'cancel_order')!.MoveCall!;
    const input = (call.arguments[3] as { Input: number }).Input;
    expect(data.inputs[input]!.Pure!.bytes).toBe(bcs.U128.serialize(id).toBase64());
    expect(data.commands.at(-1)?.MoveCall?.function).toBe('withdraw_settled_amounts');
    expect(data.commands.some((c) => c.TransferObjects)).toBe(false);
    expect(() => buildCancelOrder(client, owner, manager, '-1')).toThrow();
  });
});

describe('limit order constraints', () => {
  const rules = { tick: 1000n, lot: 100000000n, minimum: 1000000000n };
  const input = {
    side: 'buy' as const,
    price: '1.001',
    quantity: '1.1',
    postOnly: false,
    hours: 24 as const,
  };
  it('scales prices and quantities exactly and rounds quote requirements up', () => {
    expect(validateLimitOrder(input, rules)).toEqual({
      price: 1001000n,
      quantity: 1100000000n,
      quoteAmount: 1101100n,
    });
    expect(
      validateLimitOrder(
        { ...input, price: '0.000001', quantity: '1.000000001' },
        { tick: 1n, lot: 1n, minimum: 1n },
      ).quoteAmount,
    ).toBe(2n);
    expect(
      validateLimitOrder({ ...input, quantity: '9007199.254740993' }, { ...rules, lot: 1n })
        .quantity,
    ).toBe(9007199254740993n);
  });
  it.each(Object.entries(MARKETS))(
    'uses %s asset precision and trading balances',
    (marketId, market) => {
      const priceScale = priceDecimals(marketId as keyof typeof MARKETS);
      const baseUnits = 10n ** BigInt(market.base.decimals);
      const quoteUnits = 10n ** BigInt(market.quote.decimals);
      const coins = getTradingCoins(marketId as keyof typeof MARKETS);

      expect(priceScale).toBe(9 + market.quote.decimals - market.base.decimals);
      expect(coins.map((coin) => coin.symbol)).toEqual([
        ...new Set([market.base.symbol, market.quote.symbol, market.fee.symbol]),
      ]);
      expect(
        validateLimitOrder(
          { ...input, price: '1', quantity: '1' },
          { tick: 1n, lot: 1n, minimum: 1n },
          marketId as keyof typeof MARKETS,
        ),
      ).toEqual({
        price: 10n ** BigInt(priceScale),
        quantity: baseUnits,
        quoteAmount: quoteUnits,
      });
    },
  );
  it.each([
    { price: '1.0001' },
    { price: '0' },
    { quantity: '0.9' },
    { quantity: '1.01' },
    { quantity: '1.0000000001' },
  ])('rejects invalid tick, lot, minimum or precision: %j', (patch) => {
    expect(() => validateLimitOrder({ ...input, ...patch }, rules)).toThrow();
  });
  it.each([false, true])(
    'builds exact limit arguments with post-only=%s and prevents self matching',
    (postOnly) => {
      const { client } = fixture();
      const data = buildLimitOrder(client, {
        owner,
        manager,
        side: 'buy',
        price: 1001000n,
        quantity: 9007199254740993n,
        postOnly,
        expiration: 1900000000000,
        clientOrderId: '9007199254740994',
      }).getData();
      const call = data.commands.find(
        (c) => c.MoveCall?.function === 'place_limit_order',
      )!.MoveCall!;
      const value = (index: number) =>
        data.inputs[(call.arguments[index] as { Input: number }).Input]!.Pure!.bytes;
      expect(value(3)).toBe(bcs.U64.serialize(9007199254740994n).toBase64());
      expect(value(4)).toBe(bcs.U8.serialize(postOnly ? 3 : 0).toBase64());
      expect(value(5)).toBe(bcs.U8.serialize(1).toBase64());
      expect(value(6)).toBe(bcs.U64.serialize(1001000n).toBase64());
      expect(value(7)).toBe(bcs.U64.serialize(9007199254740993n).toBase64());
      expect(value(10)).toBe(bcs.U64.serialize(1900000000000n).toBase64());
    },
  );
  it('rejects insufficient manager funds before requesting a signature', async () => {
    const { client, simulate, registry, ownership } = fixture();
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(ownership)
      .mockResolvedValueOnce(result([[{ bcs: bcs.bool().serialize(false).toBytes() }]]))
      .mockResolvedValueOnce(result([[u64(0n)], [u64(0n)], [u64(0n)]]))
      .mockResolvedValueOnce(result([[u64(1000n), u64(100000000n), u64(1000000000n)]]))
      .mockResolvedValueOnce(result([[u64(10n), u64(5n)]]));
    await expect(prepareLimitOrder(client, owner, manager, input)).rejects.toThrow(
      'Thiếu tiền khả dụng',
    );
  });
  it.each([false, true])(
    'requires a simulated resting order for post-only: resting=%s',
    async (resting) => {
      const { client, simulate, registry, ownership } = fixture();
      const build = vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1]));
      const parsed = new Transaction();
      vi.spyOn(parsed, 'getDigest').mockResolvedValue('A'.repeat(44));
      const from = vi.spyOn(Transaction, 'from').mockReturnValue(parsed);
      const random = vi.spyOn(crypto, 'getRandomValues').mockImplementation(((
        array: BigUint64Array,
      ) => {
        array[0] = 123n;
        return array;
      }) as typeof crypto.getRandomValues);
      try {
        const order = {
          balance_manager_id: manager,
          order_id: '1',
          client_order_id: '123',
          quantity: '1100000000',
          filled_quantity: '0',
          fee_is_deep: true,
          order_deep_price: { asset_is_base: true, deep_per_asset: '1' },
          epoch: '1',
          status: 0,
          expire_timestamp: '1900000000000',
        };
        simulate
          .mockResolvedValueOnce(registry)
          .mockResolvedValueOnce(ownership)
          .mockResolvedValueOnce(result([[{ bcs: bcs.bool().serialize(false).toBytes() }]]))
          .mockResolvedValueOnce(
            result([[u64(999999999999n)], [u64(999999999999n)], [u64(999999999999n)]]),
          )
          .mockResolvedValueOnce(result([[u64(1000n), u64(100000000n), u64(1000000000n)]]))
          .mockResolvedValueOnce(result([[u64(10n), u64(5n)]]))
          .mockResolvedValueOnce({
            Transaction: {
              effects: {
                gasUsed: { computationCost: '10', storageCost: '20', storageRebate: '5' },
              },
            },
            commandResults: [
              {
                returnValues: [
                  {
                    bcs: bcs
                      .vector(Order)
                      .serialize(resting ? [order] : [])
                      .toBytes(),
                  },
                ],
              },
            ],
          } as never);
        const promise = prepareLimitOrder(client, owner, manager, { ...input, postOnly: true });
        if (resting) expect((await promise).deepFee).toBe(5n);
        else await expect(promise).rejects.toThrow('Post-only không tạo lệnh');
      } finally {
        build.mockRestore();
        from.mockRestore();
        random.mockRestore();
      }
    },
  );
});
const u64 = (value: bigint) => ({ bcs: bcs.U64.serialize(value).toBytes() });
const result = (values: { bcs: Uint8Array }[][]) =>
  ({ Transaction: {}, commandResults: values.map((returnValues) => ({ returnValues })) }) as never;
function fixture(market: MarketDefinition = MARKET) {
  const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://example.com' });
  vi.spyOn(client.ledgerService, 'getServiceInfo').mockResolvedValue({
    response: { chain: 'testnet' },
  } as never);
  const packageId = testnetPackageIds.DEEPBOOK_PACKAGE_ID;
  vi.spyOn(client.movePackageService, 'getPackage').mockResolvedValue({
    response: { package: { storageId: packageId, originalId: packageId } },
  } as never);
  vi.spyOn(client.core, 'getObject').mockResolvedValue({
    object: { type: `${packageId}::balance_manager::BalanceManager`, owner: { $kind: 'Shared' } },
  } as never);
  const simulate = vi.spyOn(client.core, 'simulateTransaction');
  const registry = result([[{ bcs: bcs.Address.serialize(market.pool).toBytes() }]]);
  const ownership = result([[{ bcs: bcs.Address.serialize(owner).toBytes() }]]);
  vi.spyOn(client.core, 'getBalance').mockResolvedValue({
    balance: { balance: '999999999999999999' },
  } as never);
  return { client, simulate, registry, ownership };
}
describe('BalanceManager transactions', () => {
  it('creates, registers and shares a manager for the wallet without issuing capabilities', () => {
    const { client } = fixture();
    const data = buildAccountAction(client, owner, { kind: 'create' }).getData();
    const calls = data.commands.flatMap((c) => (c.MoveCall ? [c.MoveCall.function] : []));
    expect(calls).toEqual([
      'new_with_custom_owner',
      'register_balance_manager',
      'public_share_object',
    ]);
    expect(data.sender).toBe(owner);
  });
  it.each(['deposit', 'withdraw'] as const)(
    'preserves raw precision for %s and limits withdrawals to the owner',
    (kind) => {
      const { client } = fixture();
      const data = buildAccountAction(client, owner, {
        kind,
        manager,
        coin: 'SUI',
        amount: '9007199.254740993',
      }).getData();
      const pure = data.inputs.flatMap((input) => (input.Pure ? [input.Pure.bytes] : []));
      if (kind === 'withdraw') {
        expect(pure).toContain(bcs.U64.serialize(9007199254740993n).toBase64());
        expect(pure).toContain(bcs.Address.serialize(owner).toBase64());
        expect(data.commands.at(-1)?.TransferObjects).toBeDefined();
      } else
        expect(
          JSON.stringify(data, (_key, v) => (typeof v === 'bigint' ? String(v) : v)),
        ).toContain('9007199254740993');
    },
  );
  it('rejects an unowned manager before reading or spending balances', async () => {
    const { client, simulate, registry } = fixture();
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(result([[{ bcs: bcs.Address.serialize(manager).toBytes() }]]));
    await expect(readTradingAccount(client, owner, manager)).rejects.toThrow('không thuộc ví');
    expect(client.core.getBalance).not.toHaveBeenCalled();
  });
  it('rejects a manager outside the verified DeepBook package before reading balances', async () => {
    const { client, simulate, registry } = fixture();
    simulate.mockResolvedValueOnce(registry);
    vi.mocked(client.core.getObject).mockResolvedValueOnce({
      object: {
        type: `${owner}::balance_manager::BalanceManager`,
        owner: { $kind: 'Shared' },
      },
    } as never);
    await expect(readTradingAccount(client, owner, manager)).rejects.toThrow(
      'Đối tượng không phải BalanceManager của DeepBook Testnet.',
    );
    expect(client.core.getBalance).not.toHaveBeenCalled();
  });
  it('reads wallet, available, locked and settled balances without number conversion', async () => {
    const { client, simulate, registry, ownership } = fixture();
    const balances = { base: '9007199254740993', quote: '2', deep: '3' };
    const account = Account.serialize({
      epoch: 1,
      open_orders: { contents: [] },
      taker_volume: 0,
      maker_volume: 0,
      active_stake: 0,
      inactive_stake: 0,
      created_proposal: false,
      voted_proposal: null,
      unclaimed_rebates: { base: 0, quote: 0, deep: 0 },
      settled_balances: balances,
      owed_balances: { base: 0, quote: 0, deep: 0 },
    }).toBytes();
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(ownership)
      .mockResolvedValueOnce(result([[{ bcs: bcs.bool().serialize(true).toBytes() }]]))
      .mockResolvedValueOnce(
        result([
          [u64(9007199254740993n)],
          [u64(2n)],
          [u64(3n)],
          [u64(4n), u64(5n), u64(6n)],
          [{ bcs: account }],
        ]),
      );
    const data = await readTradingAccount(client, owner, manager);
    expect(data.available.SUI).toBe(9007199254740993n);
    expect(data.settled.SUI).toBe(9007199254740993n);
    expect(data.locked).toEqual({ SUI: 4n, DBUSDC: 5n, DEEP: 6n });
  });
  it('deduplicates DEEP/SUI balance reads and combines DEEP base and fee settlement', async () => {
    const { client, simulate, registry, ownership } = fixture(getMarket('DEEP_SUI'));
    const account = Account.serialize({
      epoch: 1,
      open_orders: { contents: [] },
      taker_volume: 0,
      maker_volume: 0,
      active_stake: 0,
      inactive_stake: 0,
      created_proposal: false,
      voted_proposal: null,
      unclaimed_rebates: { base: 0, quote: 0, deep: 0 },
      settled_balances: { base: '6', quote: '7', deep: '8' },
      owed_balances: { base: 0, quote: 0, deep: 0 },
    }).toBytes();
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(ownership)
      .mockResolvedValueOnce(result([[{ bcs: bcs.bool().serialize(true).toBytes() }]]))
      .mockResolvedValueOnce(
        result([[u64(1n)], [u64(2n)], [u64(3n), u64(4n), u64(5n)], [{ bcs: account }]]),
      );

    const data = await readTradingAccount(client, owner, manager, 'DEEP_SUI');

    expect(data.available).toEqual({ DEEP: 1n, SUI: 2n });
    expect(data.locked).toEqual({ DEEP: 8n, SUI: 4n });
    expect(data.settled).toEqual({ DEEP: 14n, SUI: 7n });
    expect(client.core.getBalance).toHaveBeenCalledTimes(2);
  });
  it('keeps the SUI gas reserve when depositing', async () => {
    const { client, simulate, registry, ownership } = fixture();
    vi.mocked(client.core.getBalance).mockResolvedValue({
      balance: { balance: '1000000000' },
    } as never);
    simulate
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(registry)
      .mockResolvedValueOnce(ownership)
      .mockResolvedValueOnce(result([[{ bcs: bcs.bool().serialize(false).toBytes() }]]))
      .mockResolvedValueOnce(result([[u64(0n)], [u64(0n)], [u64(0n)]]));
    await expect(
      prepareAccountAction(client, owner, { kind: 'deposit', manager, coin: 'SUI', amount: '1' }),
    ).rejects.toThrow('giữ lại 0,1 SUI');
  });
});
