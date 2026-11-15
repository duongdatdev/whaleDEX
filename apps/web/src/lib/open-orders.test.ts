import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Order } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { MARKET } from './deepbook';
import { prepareCancelOrder, readOpenOrders } from './open-orders';

const mocks = vi.hoisted(() => ({
  verifyMarket: vi.fn(),
  verifyBalanceManager: vi.fn(),
}));

vi.mock('./deepbook', async (importOriginal) => {
  const original = await importOriginal<typeof import('./deepbook')>();
  return { ...original, verifyMarket: mocks.verifyMarket };
});

vi.mock('./balance-manager', () => ({ verifyBalanceManager: mocks.verifyBalanceManager }));

const owner = `0x${'1'.repeat(64)}`;
const managerId = `0x${'2'.repeat(64)}`;
const otherManagerId = `0x${'3'.repeat(64)}`;
const simulatedCancel = {
  $kind: 'Transaction',
  Transaction: {
    effects: {
      gasUsed: { computationCost: '1500', storageCost: '600', storageRebate: '100' },
    },
  },
};

function encodeOrderId(side: 'buy' | 'sell', price: bigint, sequence = 1n) {
  return ((side === 'sell' ? 1n : 0n) << 127n) | (price << 64n) | sequence;
}

function rawOrder(
  orderId: bigint,
  overrides: Partial<{
    balance_manager_id: string;
    quantity: bigint;
    filled_quantity: bigint;
    status: number;
  }> = {},
) {
  return Order.serialize({
    balance_manager_id: overrides.balance_manager_id ?? managerId,
    order_id: orderId,
    client_order_id: 1_729_000_000_001n,
    quantity: overrides.quantity ?? 10_000_000_000n,
    filled_quantity: overrides.filled_quantity ?? 0n,
    fee_is_deep: true,
    order_deep_price: { asset_is_base: true, deep_per_asset: 10n },
    epoch: 1n,
    status: overrides.status ?? 0,
    expire_timestamp: 1_800_000_000_000n,
  }).toBytes();
}

const orderList = (...ids: bigint[]) => ({
  $kind: 'Transaction',
  Transaction: {},
  commandResults: [{ returnValues: [{ bcs: bcs.vector(bcs.u128()).serialize(ids).toBytes() }] }],
});

const orderDetails = (...orders: Uint8Array[]) => ({
  $kind: 'Transaction',
  Transaction: {},
  commandResults: [
    {
      returnValues: [
        {
          bcs: bcs
            .vector(Order)
            .serialize(orders.map((bytes) => Order.parse(bytes)))
            .toBytes(),
        },
      ],
    },
  ],
});

function fixture() {
  const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://example.com' });
  const simulate = vi.spyOn(client.core, 'simulateTransaction');
  const getBalance = vi.spyOn(client.core, 'getBalance').mockResolvedValue({
    balance: {
      coinType: MARKET.base.type,
      coinBalance: '0',
      addressBalance: '0',
      balance: '500000000',
    },
  } as never);
  vi.spyOn(client.transactionExecutionService, 'simulateTransaction').mockImplementation((async (
    input: Parameters<typeof client.transactionExecutionService.simulateTransaction>[0],
  ) => {
    const transaction = input.transaction;
    const kind = transaction?.kind?.data;
    const programmable =
      kind?.oneofKind === 'programmableTransaction' ? kind.programmableTransaction : undefined;
    return {
      response: {
        transaction: {
          transaction: {
            ...transaction,
            kind: transaction?.kind
              ? {
                  ...transaction.kind,
                  data: {
                    oneofKind: 'programmableTransaction',
                    programmableTransaction: {
                      ...programmable,
                      inputs: (programmable?.inputs ?? []).map((input) =>
                        input.objectId && input.kind === undefined
                          ? { ...input, kind: 3, version: 1n, mutable: true }
                          : input,
                      ),
                    },
                  },
                }
              : transaction?.kind,
            gasPayment: {
              ...transaction?.gasPayment,
              objects: [
                {
                  objectId: `0x${'9'.repeat(64)}`,
                  version: 1n,
                  digest: '11111111111111111111111111111111',
                },
              ],
              owner,
              price: 1n,
              budget: 250_000_000n,
            },
          },
          effects: { epoch: 1n },
        },
      },
    };
  }) as never);
  return { client, getBalance, simulate };
}

beforeEach(() => {
  mocks.verifyMarket.mockReset().mockResolvedValue({});
  mocks.verifyBalanceManager.mockReset().mockImplementation(async (_client, account, id) => ({
    id,
    owner: account,
    network: 'testnet',
    packageOriginalId: `0x${'4'.repeat(64)}`,
  }));
});

describe('DeepBook open orders and cancellation', () => {
  it('reads partial fills and exact order amounts for the verified manager', async () => {
    const { client, simulate } = fixture();
    const id = encodeOrderId('buy', 2_500_000n);
    simulate
      .mockResolvedValueOnce(orderList(id) as never)
      .mockResolvedValueOnce(orderDetails(rawOrder(id, { filled_quantity: 2_345n })) as never);

    const orders = await readOpenOrders(client, owner, managerId);

    expect(orders).toEqual([
      {
        orderId: id.toString(),
        clientOrderId: 1_729_000_000_001n,
        managerId,
        side: 'buy',
        price: 2_500_000n,
        quantity: 10_000_000_000n,
        filledQuantity: 2_345n,
        remainingQuantity: 9_999_997_655n,
        feeIsDeep: true,
        statusCode: 0,
        expiration: 1_800_000_000_000n,
        status: 'partially-filled',
      },
    ]);
    expect(mocks.verifyBalanceManager).toHaveBeenCalledWith(client, owner, managerId);
    expect(mocks.verifyMarket).toHaveBeenCalledWith(client);
  });

  it('returns an empty list without requesting order details', async () => {
    const { client, simulate } = fixture();
    simulate.mockResolvedValueOnce(orderList() as never);

    await expect(readOpenOrders(client, owner, managerId)).resolves.toEqual([]);
    expect(simulate).toHaveBeenCalledOnce();
  });

  it('rejects an order whose on-chain manager does not match the verified manager', async () => {
    const { client, simulate } = fixture();
    const id = encodeOrderId('sell', 3_000_000n);
    simulate
      .mockResolvedValueOnce(orderList(id) as never)
      .mockResolvedValueOnce(
        orderDetails(rawOrder(id, { balance_manager_id: otherManagerId })) as never,
      );

    await expect(readOpenOrders(client, owner, managerId)).rejects.toThrow(
      'Order không thuộc BalanceManager đã xác minh',
    );
  });

  it('builds and simulates a cancel for the exact open order without signing', async () => {
    const { client, simulate } = fixture();
    const id = encodeOrderId('sell', 2_750_000n);
    simulate
      .mockResolvedValueOnce(orderList(id) as never)
      .mockResolvedValueOnce(orderDetails(rawOrder(id, { filled_quantity: 1_000n })) as never)
      .mockResolvedValueOnce(simulatedCancel as never);

    const prepared = await prepareCancelOrder(client, owner, managerId, id.toString());
    const transactionData = prepared.transaction.getData();

    expect(prepared.orderId).toBe(id.toString());
    expect(prepared.owner).toBe(owner);
    expect(prepared.managerId).toBe(managerId);
    expect(prepared.order.filledQuantity).toBe(1_000n);
    expect(prepared.order.remainingQuantity).toBe(9_999_999_000n);
    expect(prepared.gasEstimate).toBe(2_000n);
    expect(transactionData.sender).toBe(owner);
    expect(transactionData.gasData.budget).toBe('250000000');
    expect(JSON.stringify(transactionData)).toContain('cancel_live_order');
    expect(simulate).toHaveBeenCalledTimes(3);
  });

  it('rejects an order that filled or closed before the cancel preflight', async () => {
    const { client, simulate } = fixture();
    const id = encodeOrderId('buy', 2_500_000n);
    simulate.mockResolvedValueOnce(orderList() as never);

    await expect(prepareCancelOrder(client, owner, managerId, id.toString())).rejects.toThrow(
      'Lệnh không còn mở',
    );
    expect(simulate).toHaveBeenCalledOnce();
  });

  it('requires the cancel gas reserve before building a transaction', async () => {
    const { client, getBalance, simulate } = fixture();
    const id = encodeOrderId('buy', 2_500_000n);
    simulate
      .mockResolvedValueOnce(orderList(id) as never)
      .mockResolvedValueOnce(orderDetails(rawOrder(id)) as never);
    getBalance.mockResolvedValueOnce({
      balance: {
        coinType: MARKET.base.type,
        coinBalance: '0',
        addressBalance: '0',
        balance: '249999999',
      },
    } as never);

    await expect(prepareCancelOrder(client, owner, managerId, id.toString())).rejects.toThrow(
      '0,25 SUI',
    );
    expect(simulate).toHaveBeenCalledTimes(2);
  });

  it('leaves a cancel-simulation race unresolved without retrying', async () => {
    const { client, simulate } = fixture();
    const id = encodeOrderId('buy', 2_500_000n);
    simulate
      .mockResolvedValueOnce(orderList(id) as never)
      .mockResolvedValueOnce(orderDetails(rawOrder(id)) as never)
      .mockResolvedValueOnce({ $kind: 'FailedTransaction', FailedTransaction: {} } as never);

    await expect(prepareCancelOrder(client, owner, managerId, id.toString())).rejects.toThrow(
      'không tự gửi lại',
    );
    expect(simulate).toHaveBeenCalledTimes(3);
  });

  it('rejects invalid u128 order identifiers before any chain read', async () => {
    const { client, simulate } = fixture();

    await expect(
      prepareCancelOrder(client, owner, managerId, '340282366920938463463374607431768211456'),
    ).rejects.toThrow('vượt giới hạn u128');
    expect(simulate).not.toHaveBeenCalled();
  });

  it('does not accept an invalid owner address', async () => {
    const { client } = fixture();

    await expect(readOpenOrders(client, 'wallet', managerId)).rejects.toThrow(
      'Địa chỉ ví Sui không hợp lệ',
    );
    expect(mocks.verifyBalanceManager).not.toHaveBeenCalled();
  });
});
