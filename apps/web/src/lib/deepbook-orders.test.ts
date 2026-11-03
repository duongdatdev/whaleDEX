import { Account } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { describe, expect, it, vi } from 'vitest';
import { MARKET } from './deepbook';
import { buildAccountAction, prepareAccountAction, readTradingAccount } from './deepbook-orders';

const owner = `0x${'1'.repeat(64)}`;
const manager = `0x${'2'.repeat(64)}`;
const u64 = (value: bigint) => ({ bcs: bcs.U64.serialize(value).toBytes() });
const result = (values: { bcs: Uint8Array }[][]) =>
  ({ Transaction: {}, commandResults: values.map((returnValues) => ({ returnValues })) }) as never;
function fixture() {
  const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://example.com' });
  vi.spyOn(client.ledgerService, 'getServiceInfo').mockResolvedValue({
    response: { chain: 'testnet' },
  } as never);
  const simulate = vi.spyOn(client.core, 'simulateTransaction');
  const registry = result([[{ bcs: bcs.Address.serialize(MARKET.pool).toBytes() }]]);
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
