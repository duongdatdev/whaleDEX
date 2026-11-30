import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bcs } from '@mysten/sui/bcs';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { MARKET } from './deepbook';
import { prepareLimitOrder, type LimitOrderRequest } from './limit-order';

const mocks = vi.hoisted(() => ({
  verifyMarket: vi.fn(),
  readPortfolio: vi.fn(),
}));

vi.mock('./deepbook', async (importOriginal) => {
  const original = await importOriginal<typeof import('./deepbook')>();
  return { ...original, verifyMarket: mocks.verifyMarket };
});

vi.mock('./balance-manager', () => ({ readBalanceManagerPortfolio: mocks.readPortfolio }));

const owner = `0x${'1'.repeat(64)}`;
const managerId = `0x${'2'.repeat(64)}`;
const u64 = (value: bigint) => ({ bcs: bcs.U64.serialize(value).toBytes() });

const rulesAndFees = (tickSize = 1_000n, lotSize = 100_000_000n, minimum = 1_000_000_000n) => ({
  $kind: 'Transaction',
  Transaction: {},
  commandResults: [
    { returnValues: [u64(tickSize), u64(lotSize), u64(minimum)] },
    { returnValues: [u64(800_000n), u64(200_000n), u64(3_000_000n)] },
  ],
});

const canPlace = (value: boolean) => ({
  $kind: 'Transaction',
  Transaction: {},
  commandResults: [{ returnValues: [{ bcs: bcs.bool().serialize(value).toBytes() }] }],
});

const simulatedOrder = {
  $kind: 'Transaction',
  Transaction: {
    effects: {
      gasUsed: { computationCost: '1500', storageCost: '600', storageRebate: '100' },
    },
  },
};

function fixture() {
  const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://example.com' });
  const getBalance = vi.spyOn(client.core, 'getBalance').mockResolvedValue({
    balance: {
      coinType: MARKET.base.type,
      coinBalance: '0',
      addressBalance: '0',
      balance: '500000000',
    },
  } as never);
  const simulate = vi.spyOn(client.core, 'simulateTransaction');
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

function request(overrides: Partial<LimitOrderRequest> = {}): LimitOrderRequest {
  return {
    owner,
    managerId,
    side: 'buy',
    price: '2.5',
    quantity: '1',
    clientOrderId: '1729000000001',
    timeInForce: 'POST_ONLY',
    ...overrides,
  };
}

beforeEach(() => {
  mocks.verifyMarket.mockReset().mockResolvedValue({});
  mocks.readPortfolio.mockReset().mockImplementation(async () => ({
    owner,
    managerId,
    updatedAt: Date.now(),
    available: { SUI: 3_000_000_000n, DBUSDC: 10_000_000n, DEEP: 10_000_000n },
    locked: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    settled: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
  }));
});

describe('DeepBook limit-order preflight', () => {
  it('converts exact price and quantity, checks fees, and prepares a POST_ONLY transaction', async () => {
    const { client, getBalance, simulate } = fixture();
    simulate
      .mockResolvedValueOnce(rulesAndFees() as never)
      .mockResolvedValueOnce(canPlace(true) as never)
      .mockResolvedValueOnce(simulatedOrder as never);

    const prepared = await prepareLimitOrder(client, request());

    expect(prepared.price).toBe(2_500_000n);
    expect(prepared.quantity).toBe(1_000_000_000n);
    expect(prepared.clientOrderId).toBe('1729000000001');
    expect(prepared.timeInForce).toBe('POST_ONLY');
    expect(prepared.takerFeeRate).toBe(800_000n);
    expect(prepared.makerFeeRate).toBe(200_000n);
    expect(prepared.minimumDeepStake).toBe(3_000_000n);
    expect(prepared.gasEstimate).toBe(2_000n);
    expect(getBalance).toHaveBeenCalledWith({ owner });
    expect(mocks.verifyMarket).toHaveBeenCalledWith(client);
    expect(mocks.readPortfolio).toHaveBeenCalledWith(client, owner, managerId);
    expect(simulate).toHaveBeenCalledTimes(3);

    const transaction = prepared.transaction.getData();
    const serialized = JSON.stringify(transaction, (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    const pure = transaction.inputs.flatMap((input) => (input.Pure ? [input.Pure.bytes] : []));
    expect(transaction.sender).toBe(owner);
    expect(transaction.gasData.budget).toBe('250000000');
    expect(serialized).toContain('place_limit_order');
    expect(pure).toContain(bcs.U64.serialize(2_500_000n).toBase64());
    expect(pure).toContain(bcs.U64.serialize(1_000_000_000n).toBase64());
    expect(pure).toContain(bcs.U64.serialize(1_729_000_000_001n).toBase64());
  });

  it('keeps large numeric inputs exact without converting through JavaScript numbers', async () => {
    const { client, simulate } = fixture();
    simulate
      .mockResolvedValueOnce(rulesAndFees(1n) as never)
      .mockResolvedValueOnce(canPlace(true) as never)
      .mockResolvedValueOnce(simulatedOrder as never);

    const prepared = await prepareLimitOrder(
      client,
      request({ side: 'sell', price: '9007199254.740993', quantity: '1' }),
    );

    expect(prepared.price).toBe(9_007_199_254_740_993n);
    expect(prepared.quantity).toBe(1_000_000_000n);
  });

  it.each([
    ['GTC', 0],
    ['IOC', 1],
    ['FOK', 2],
    ['POST_ONLY', 3],
  ] as const)('encodes %s using the matching DeepBook order type', async (timeInForce, value) => {
    const { client, simulate } = fixture();
    simulate
      .mockResolvedValueOnce(rulesAndFees() as never)
      .mockResolvedValueOnce(canPlace(true) as never)
      .mockResolvedValueOnce(simulatedOrder as never);

    const prepared = await prepareLimitOrder(client, request({ timeInForce }));
    const pure = prepared.transaction
      .getData()
      .inputs.flatMap((input) => (input.Pure ? [input.Pure.bytes] : []));

    expect(pure).toContain(bcs.U8.serialize(value).toBase64());
  });

  it('rejects an off-tick price before checking order eligibility', async () => {
    const { client, simulate } = fixture();
    simulate.mockResolvedValueOnce(rulesAndFees() as never);

    await expect(prepareLimitOrder(client, request({ price: '2.500001' }))).rejects.toThrow(
      'Giá phải khớp tick size',
    );
    expect(simulate).toHaveBeenCalledOnce();
  });

  it('rejects a quantity outside lot size or minimum size', async () => {
    const { client, simulate } = fixture();
    simulate.mockResolvedValueOnce(rulesAndFees() as never);

    await expect(prepareLimitOrder(client, request({ quantity: '1.01' }))).rejects.toThrow(
      'Số lượng phải đạt minimum size và khớp lot size',
    );
    expect(simulate).toHaveBeenCalledOnce();
  });

  it('checks the required base or quote balance using integer arithmetic', async () => {
    const { client, simulate } = fixture();
    mocks.readPortfolio.mockResolvedValueOnce({
      owner,
      managerId,
      updatedAt: Date.now(),
      available: { SUI: 3_000_000_000n, DBUSDC: 2_499_999n, DEEP: 10_000_000n },
      locked: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
      settled: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    });
    simulate.mockResolvedValueOnce(rulesAndFees() as never);

    await expect(prepareLimitOrder(client, request())).rejects.toThrow(
      'BalanceManager không đủ DBUSDC khả dụng',
    );
    expect(simulate).toHaveBeenCalledOnce();
  });

  it('rounds the required quote balance up when the base quantity has a remainder', async () => {
    const { client, simulate } = fixture();
    mocks.readPortfolio.mockResolvedValueOnce({
      owner,
      managerId,
      updatedAt: Date.now(),
      available: { SUI: 3_000_000_000n, DBUSDC: 2_500_000n, DEEP: 10_000_000n },
      locked: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
      settled: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    });
    simulate.mockResolvedValueOnce(rulesAndFees(1n, 1n, 1n) as never);

    await expect(prepareLimitOrder(client, request({ quantity: '1.000000001' }))).rejects.toThrow(
      'BalanceManager không đủ DBUSDC khả dụng',
    );
    expect(simulate).toHaveBeenCalledOnce();
  });

  it('requires the full order gas reserve in the connected wallet', async () => {
    const { client, getBalance, simulate } = fixture();
    getBalance.mockResolvedValueOnce({
      balance: {
        coinType: MARKET.base.type,
        coinBalance: '0',
        addressBalance: '0',
        balance: '249999999',
      },
    } as never);

    await expect(prepareLimitOrder(client, request())).rejects.toThrow('ít nhất 0,25 SUI');
    expect(simulate).not.toHaveBeenCalled();
  });

  it('rejects a transaction the chain says cannot be placed due to funds or fees', async () => {
    const { client, simulate } = fixture();
    simulate
      .mockResolvedValueOnce(rulesAndFees() as never)
      .mockResolvedValueOnce(canPlace(false) as never);

    await expect(prepareLimitOrder(client, request())).rejects.toThrow(
      'BalanceManager chưa đủ tài sản hoặc DEEP',
    );
    expect(simulate).toHaveBeenCalledTimes(2);
  });

  it('fails closed when POST_ONLY simulation rejects the order', async () => {
    const { client, simulate } = fixture();
    simulate
      .mockResolvedValueOnce(rulesAndFees() as never)
      .mockResolvedValueOnce(canPlace(true) as never)
      .mockResolvedValueOnce({ $kind: 'FailedTransaction', FailedTransaction: {} } as never);

    await expect(prepareLimitOrder(client, request())).rejects.toThrow(
      'Mô phỏng lệnh POST_ONLY thất bại',
    );
  });

  it('requires a numeric u64 client order ID and a future expiration', async () => {
    const { client, simulate } = fixture();

    await expect(prepareLimitOrder(client, request({ clientOrderId: 'order-1' }))).rejects.toThrow(
      'Client order ID phải là chuỗi số nguyên',
    );
    await expect(
      prepareLimitOrder(client, request({ clientOrderId: '18446744073709551616' })),
    ).rejects.toThrow('Client order ID vượt giới hạn u64');
    await expect(
      prepareLimitOrder(client, request({ expiration: BigInt(Date.now()) - 1n })),
    ).rejects.toThrow('Thời hạn lệnh phải là thời điểm tương lai hợp lệ');
    expect(simulate).not.toHaveBeenCalled();
  });
});
