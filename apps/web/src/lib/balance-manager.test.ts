import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Account, testnetCoins, testnetPackageIds } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { GAS_BUDGET, MARKET } from './deepbook';
import {
  buildRegisterBalanceManagerTransaction,
  buildCreateBalanceManagerTransaction,
  extractCreatedBalanceManagerId,
  findOwnedBalanceManagers,
  prepareBalanceManagerDeposit,
  prepareBalanceManagerWithdrawal,
  readBalanceManagerPortfolio,
  verifyBalanceManager,
  verifyBalanceManagerCapability,
  type BalanceManagerCoinKey,
} from './balance-manager';
import { prepareSubaccountTransfer } from './subaccounts';

const owner = `0x${'1'.repeat(64)}`;
const otherOwner = `0x${'2'.repeat(64)}`;
const managerId = `0x${'3'.repeat(64)}`;
const capabilityId = `0x${'4'.repeat(64)}`;
const packageOriginalId = `0x${'5'.repeat(64)}`;
const managerType = `${packageOriginalId}::balance_manager::BalanceManager`;
const coinId = `0x${'8'.repeat(64)}`;

function fixture() {
  const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://example.com' });
  vi.spyOn(client.ledgerService, 'getServiceInfo').mockReturnValue(
    Promise.resolve({ response: { chain: 'testnet' } }) as never,
  );
  vi.spyOn(client.movePackageService, 'getPackage').mockReturnValue(
    Promise.resolve({
      response: {
        package: {
          storageId: testnetPackageIds.DEEPBOOK_PACKAGE_ID,
          originalId: packageOriginalId,
        },
      },
    }) as never,
  );
  return client;
}

function managerObject(type = managerType) {
  return {
    object: {
      objectId: managerId,
      type,
      owner: { $kind: 'Shared', Shared: { initialSharedVersion: '1' } },
    },
  };
}

function simulatedAddress(address: string) {
  return {
    $kind: 'Transaction',
    Transaction: {},
    commandResults: [{ returnValues: [{ bcs: bcs.Address.serialize(address).toBytes() }] }],
  };
}

function simulatedBalance(amount: bigint) {
  return {
    $kind: 'Transaction',
    Transaction: {},
    commandResults: [{ returnValues: [{ bcs: bcs.U64.serialize(amount).toBytes() }] }],
  };
}

function simulatedEffects() {
  return {
    $kind: 'Transaction',
    Transaction: {
      effects: { gasUsed: { computationCost: '1000', storageCost: '0', storageRebate: '0' } },
    },
  };
}

function simulatedFailure() {
  return { $kind: 'FailedTransaction', FailedTransaction: {} };
}

function balanceSnapshot(amount: bigint, coinType = MARKET.base.type) {
  return {
    balance: {
      coinType,
      coinBalance: amount.toString(),
      addressBalance: '0',
      balance: amount.toString(),
    },
  };
}

function mockDepositCoinSelection(
  client: SuiGrpcClient,
  amount: bigint,
  coinType = MARKET.quote.type,
) {
  vi.spyOn(client.core, 'listCoins').mockResolvedValue({
    objects: [
      {
        objectId: coinId,
        version: '1',
        digest: '11111111111111111111111111111111',
        owner: { $kind: 'AddressOwner', AddressOwner: owner },
        type: coinType,
        balance: amount.toString(),
      },
    ],
    hasNextPage: false,
    cursor: null,
  } as never);
}

function mockTransactionResolution(client: SuiGrpcClient) {
  const simulate = async (
    input: Parameters<typeof client.transactionExecutionService.simulateTransaction>[0],
  ) => {
    const transaction = input.transaction;
    const transactionKind = transaction?.kind?.data;
    const programmable =
      transactionKind?.oneofKind === 'programmableTransaction'
        ? transactionKind.programmableTransaction
        : undefined;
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
              budget: GAS_BUDGET,
            },
          },
          effects: { epoch: 1n },
        },
      },
    } as never;
  };
  vi.spyOn(client.transactionExecutionService, 'simulateTransaction').mockImplementation(
    simulate as never,
  );
}

describe('DeepBook BalanceManager safeguards', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('builds a Testnet create-and-share transaction for the wallet to sign', async () => {
    const client = fixture();
    const transaction = await buildCreateBalanceManagerTransaction(client, owner);
    const data = transaction.getData();
    const serialized = JSON.stringify(data);

    expect(data.sender).toBe(owner);
    expect(serialized).toContain(`"package":"${testnetPackageIds.DEEPBOOK_PACKAGE_ID}"`);
    expect(serialized).toContain('"function":"new"');
    expect(serialized).toContain('"function":"public_share_object"');
  });

  it('extracts only a newly created BalanceManager from wallet execution effects', async () => {
    const client = fixture();
    await expect(
      extractCreatedBalanceManagerId(client, {
        Transaction: {
          effects: {
            changedObjects: [
              { idOperation: 'Created', objectId: capabilityId },
              { idOperation: 'Created', objectId: managerId },
            ],
          },
          objectTypes: {
            [capabilityId]: `${packageOriginalId}::balance_manager::TradeCap`,
            [managerId]: managerType,
          },
        },
      }),
    ).resolves.toBe(managerId);
    await expect(extractCreatedBalanceManagerId(client, {})).rejects.toThrow(
      'Không tìm thấy BalanceManager mới trong kết quả giao dịch ví.',
    );
  });

  it('builds registry registration only after verifying manager ownership', async () => {
    const client = fixture();
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(owner) as never,
    );

    const transaction = await buildRegisterBalanceManagerTransaction(client, owner, managerId);
    const data = transaction.getData();
    const serialized = JSON.stringify(data);

    expect(data.sender).toBe(owner);
    expect(serialized).toContain('"function":"register_balance_manager"');
    expect(serialized).toContain(testnetPackageIds.REGISTRY_ID);

    const otherOwnerClient = fixture();
    vi.spyOn(otherOwnerClient.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(otherOwnerClient.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(otherOwner) as never,
    );
    await expect(
      buildRegisterBalanceManagerTransaction(otherOwnerClient, owner, managerId),
    ).rejects.toThrow('BalanceManager không thuộc ví hiện tại.');
  });

  it('discovers registry managers only after matching the deployed package and Move owner', async () => {
    const client = fixture();
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction')
      .mockResolvedValueOnce({
        $kind: 'Transaction',
        Transaction: {},
        commandResults: [
          { returnValues: [{ bcs: bcs.vector(bcs.Address).serialize([managerId]).toBytes() }] },
        ],
      } as never)
      .mockResolvedValueOnce(simulatedAddress(owner) as never);

    await expect(findOwnedBalanceManagers(client, owner)).resolves.toEqual([
      { id: managerId, owner, network: 'testnet', packageOriginalId },
    ]);
  });

  it('reads wallet-account balances as exact bigint values from the Testnet pool', async () => {
    const client = fixture();
    const settled = Account.serialize({
      epoch: 1n,
      open_orders: { contents: [] },
      taker_volume: 0n,
      maker_volume: 0n,
      active_stake: 0n,
      inactive_stake: 0n,
      created_proposal: false,
      voted_proposal: null,
      unclaimed_rebates: { base: 0n, quote: 0n, deep: 0n },
      settled_balances: { base: 700n, quote: 800n, deep: 900n },
      owed_balances: { base: 0n, quote: 0n, deep: 0n },
    }).toBytes();
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction')
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce({
        $kind: 'Transaction',
        Transaction: {},
        commandResults: [
          ...[11n, 22n, 33n, 44n, 55n, 66n].map((amount) => ({
            returnValues: [{ bcs: bcs.U64.serialize(amount).toBytes() }],
          })),
          {
            returnValues: [
              { bcs: bcs.U64.serialize(70n).toBytes() },
              { bcs: bcs.U64.serialize(80n).toBytes() },
              { bcs: bcs.U64.serialize(90n).toBytes() },
            ],
          },
          { returnValues: [{ bcs: settled }] },
        ],
      } as never);

    await expect(readBalanceManagerPortfolio(client, owner, managerId)).resolves.toMatchObject({
      owner,
      managerId,
      available: { SUI: 11n, DBUSDC: 22n, DEEP: 33n, DBUSDT: 44n, WAL: 55n, DBTC: 66n },
      locked: { SUI: 70n, DBUSDC: 80n, DEEP: 90n },
      settled: { SUI: 700n, DBUSDC: 800n, DEEP: 900n },
    });
  });

  it('uses the SDK Testnet coin types for all six supported deposits and withdrawals', async () => {
    for (const coinKey of ['DBUSDT', 'WAL', 'DBTC'] as const) {
      const client = fixture();
      const amount = 123n;
      vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
      vi.spyOn(client.core, 'simulateTransaction')
        .mockResolvedValueOnce(simulatedAddress(owner) as never)
        .mockResolvedValueOnce(simulatedEffects() as never);
      mockTransactionResolution(client);
      vi.spyOn(client.core, 'getBalance').mockImplementation(
        async ({ coinType }) =>
          (coinType === testnetCoins.SUI!.type
            ? balanceSnapshot(1_000_000_000n, coinType)
            : balanceSnapshot(amount, coinType)) as never,
      );
      mockDepositCoinSelection(client, amount, testnetCoins[coinKey]!.type);

      const prepared = await prepareBalanceManagerDeposit(
        client,
        owner,
        managerId,
        coinKey,
        amount,
      );
      expect(prepared.coinKey).toBe(coinKey);
      expect(JSON.stringify(prepared.transaction.getData())).toContain(testnetCoins[coinKey]!.type);

      const withdrawalClient = fixture();
      vi.spyOn(withdrawalClient.core, 'getObject').mockResolvedValue(managerObject() as never);
      vi.spyOn(withdrawalClient.core, 'simulateTransaction')
        .mockResolvedValueOnce(simulatedAddress(owner) as never)
        .mockResolvedValueOnce(simulatedBalance(amount) as never)
        .mockResolvedValueOnce(simulatedEffects() as never);
      vi.spyOn(withdrawalClient.core, 'getBalance').mockResolvedValue(
        balanceSnapshot(1_000_000_000n) as never,
      );
      mockTransactionResolution(withdrawalClient);

      const withdrawn = await prepareBalanceManagerWithdrawal(
        withdrawalClient,
        owner,
        managerId,
        coinKey,
        amount,
      );
      expect(withdrawn.coinKey).toBe(coinKey);
      expect(JSON.stringify(withdrawn.transaction.getData())).toContain(
        testnetCoins[coinKey]!.type,
      );
    }
  });

  it('uses the canonical DBUSDT Testnet type in a subaccount transfer', async () => {
    const client = fixture();
    const destinationId = `0x${'7'.repeat(64)}`;
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction')
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce(simulatedEffects() as never);
    vi.spyOn(client, 'getBalance').mockResolvedValue(balanceSnapshot(1_000_000_000n) as never);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            owner,
            managerId,
            updatedAt: Date.now(),
            exists: true,
            available: {
              SUI: '1',
              DBUSDC: '2',
              DEEP: '3',
              DBUSDT: '1000',
              WAL: '5',
              DBTC: '6',
            },
            locked: { SUI: '0', DBUSDC: '0', DEEP: '0' },
            settled: { SUI: '0', DBUSDC: '0', DEEP: '0' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    mockTransactionResolution(client);

    const prepared = await prepareSubaccountTransfer(
      client,
      owner,
      managerId,
      destinationId,
      'DBUSDT',
      123n,
    );

    expect(prepared.coinKey).toBe('DBUSDT');
    expect(JSON.stringify(prepared.transaction.getData())).toContain(testnetCoins.DBUSDT!.type);
  });

  it('rejects a manager owned by another wallet even if its object type is valid', async () => {
    const client = fixture();
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(otherOwner) as never,
    );

    await expect(verifyBalanceManager(client, owner, managerId)).rejects.toThrow(
      'BalanceManager không thuộc ví hiện tại.',
    );
  });

  it('rejects a manager from another package or an unshared object', async () => {
    const wrongTypeClient = fixture();
    vi.spyOn(wrongTypeClient.core, 'getObject').mockResolvedValue(
      managerObject(`0x${'6'.repeat(64)}::balance_manager::BalanceManager`) as never,
    );
    await expect(verifyBalanceManager(wrongTypeClient, owner, managerId)).rejects.toThrow(
      'Đối tượng không phải BalanceManager của DeepBook Testnet.',
    );

    const ownedManagerClient = fixture();
    vi.spyOn(ownedManagerClient.core, 'getObject').mockResolvedValue({
      object: {
        objectId: managerId,
        type: managerType,
        owner: { $kind: 'AddressOwner', AddressOwner: owner },
      },
    } as never);
    await expect(verifyBalanceManager(ownedManagerClient, owner, managerId)).rejects.toThrow(
      'BalanceManager chưa được chia sẻ trên Sui Testnet.',
    );
  });

  it('rejects mainnet and a Testnet package storage id outside the SDK allowlist', async () => {
    const mainnet = new SuiGrpcClient({ network: 'mainnet', baseUrl: 'https://example.com' });
    await expect(buildCreateBalanceManagerTransaction(mainnet, owner)).rejects.toThrow(
      'Chỉ hỗ trợ Sui Testnet.',
    );

    const client = fixture();
    vi.spyOn(client.movePackageService, 'getPackage').mockReturnValue(
      Promise.resolve({
        response: {
          package: {
            storageId: `0x${'7'.repeat(64)}`,
            originalId: packageOriginalId,
          },
        },
      }) as never,
    );
    await expect(buildCreateBalanceManagerTransaction(client, owner)).rejects.toThrow(
      'DeepBook package không khớp deployment Sui Testnet trong SDK.',
    );
  });

  it('accepts only a capability owned by the wallet and bound to its manager', async () => {
    const client = fixture();
    const capBcs = bcs
      .struct('TradeCap', { id: bcs.Address, balance_manager_id: bcs.Address })
      .serialize({ id: capabilityId, balance_manager_id: managerId })
      .toBytes();
    vi.spyOn(client.core, 'getObject').mockImplementation(async ({ objectId }) => {
      if (objectId === managerId) return managerObject() as never;
      return {
        object: {
          objectId: capabilityId,
          type: `${packageOriginalId}::balance_manager::TradeCap`,
          owner: { $kind: 'AddressOwner', AddressOwner: owner },
          content: capBcs,
        },
      } as never;
    });
    vi.spyOn(client.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(owner) as never,
    );

    await expect(
      verifyBalanceManagerCapability(client, owner, managerId, capabilityId, 'trade'),
    ).resolves.toEqual({ id: capabilityId, managerId, owner, kind: 'trade' });
  });

  it('rejects a valid capability object linked to a different BalanceManager', async () => {
    const client = fixture();
    const capBcs = bcs
      .struct('TradeCap', { id: bcs.Address, balance_manager_id: bcs.Address })
      .serialize({ id: capabilityId, balance_manager_id: otherOwner })
      .toBytes();
    vi.spyOn(client.core, 'getObject').mockImplementation(async ({ objectId }) => {
      if (objectId === managerId) return managerObject() as never;
      return {
        object: {
          objectId: capabilityId,
          type: `${packageOriginalId}::balance_manager::TradeCap`,
          owner: { $kind: 'AddressOwner', AddressOwner: owner },
          content: capBcs,
        },
      } as never;
    });
    vi.spyOn(client.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(owner) as never,
    );

    await expect(
      verifyBalanceManagerCapability(client, owner, managerId, capabilityId, 'trade'),
    ).rejects.toThrow('Capability không thuộc BalanceManager đã chọn.');
  });

  it('prepares a bigint deposit after owner, token, gas, and transaction checks', async () => {
    const client = fixture();
    const amount = 9007199254740993n;
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction')
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce(simulatedEffects() as never);
    mockTransactionResolution(client);
    vi.spyOn(client.core, 'getBalance').mockImplementation(
      async ({ coinType }) =>
        (coinType === MARKET.base.type
          ? balanceSnapshot(1_000_000_000n, MARKET.base.type)
          : balanceSnapshot(amount + 100n, MARKET.quote.type)) as never,
    );
    mockDepositCoinSelection(client, amount + 100n);

    const prepared = await prepareBalanceManagerDeposit(client, owner, managerId, 'DBUSDC', amount);
    const data = prepared.transaction.getData();
    const pureInputs = data.inputs.flatMap((input) => (input.Pure ? [input.Pure.bytes] : []));

    expect(prepared.action).toBe('deposit');
    expect(prepared.amount).toBe(amount);
    expect(prepared.gasEstimate).toBe(1000n);
    expect(data.sender).toBe(owner);
    expect(data.gasData.budget).toBe(GAS_BUDGET.toString());
    expect(JSON.stringify(data)).toContain('"function":"deposit"');
    expect(pureInputs).toContain(bcs.U64.serialize(amount).toBase64());
    expect(prepared.digest).toBeTruthy();
  });

  it('rejects unauthorized managers and wallet overspend before preparing a deposit', async () => {
    const unauthorized = fixture();
    vi.spyOn(unauthorized.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(unauthorized.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(otherOwner) as never,
    );
    const unauthorizedBalances = vi.spyOn(unauthorized.core, 'getBalance');
    await expect(
      prepareBalanceManagerDeposit(unauthorized, owner, managerId, 'DBUSDC', 1n),
    ).rejects.toThrow('BalanceManager không thuộc ví hiện tại.');
    expect(unauthorizedBalances).not.toHaveBeenCalled();

    const insufficient = fixture();
    vi.spyOn(insufficient.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(insufficient.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(owner) as never,
    );
    vi.spyOn(insufficient.core, 'getBalance').mockImplementation(
      async ({ coinType }) =>
        (coinType === MARKET.base.type
          ? balanceSnapshot(1_000_000_000n, MARKET.base.type)
          : balanceSnapshot(999n, MARKET.quote.type)) as never,
    );
    await expect(
      prepareBalanceManagerDeposit(insufficient, owner, managerId, 'DBUSDC', 1000n),
    ).rejects.toThrow('Ví không đủ số dư coin');
  });

  it('reserves gas when depositing SUI and rejects amounts outside u64', async () => {
    const client = fixture();
    const amount = 950_000_000n;
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction').mockResolvedValue(
      simulatedAddress(owner) as never,
    );
    vi.spyOn(client.core, 'getBalance').mockResolvedValue(
      balanceSnapshot(amount + GAS_BUDGET - 1n) as never,
    );
    await expect(
      prepareBalanceManagerDeposit(client, owner, managerId, 'SUI', amount),
    ).rejects.toThrow('Thiếu SUI dự phòng gas');
    await expect(prepareBalanceManagerDeposit(client, owner, managerId, 'SUI', 0n)).rejects.toThrow(
      'bigint dương trong giới hạn u64',
    );
    await expect(
      prepareBalanceManagerDeposit(client, owner, managerId, 'SUI', (1n << 64n) as bigint),
    ).rejects.toThrow('bigint dương trong giới hạn u64');
  });

  it('blocks a withdrawal when the wallet cannot pay the SUI gas budget', async () => {
    const client = fixture();
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction')
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce(simulatedBalance(1000n) as never);
    vi.spyOn(client.core, 'getBalance').mockResolvedValue(
      balanceSnapshot(GAS_BUDGET - 1n) as never,
    );

    await expect(
      prepareBalanceManagerWithdrawal(client, owner, managerId, 'DBUSDC', 100n),
    ).rejects.toThrow('Thiếu SUI dự phòng gas');
  });

  it('simulates withdrawal and always transfers the coin back to the verified owner', async () => {
    const client = fixture();
    const amount = 321_000_000n;
    vi.spyOn(client.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(client.core, 'simulateTransaction')
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce(simulatedBalance(amount + 1n) as never)
      .mockResolvedValueOnce(simulatedEffects() as never);
    mockTransactionResolution(client);
    vi.spyOn(client.core, 'getBalance').mockResolvedValue(balanceSnapshot(1_000_000_000n) as never);

    const prepared = await prepareBalanceManagerWithdrawal(client, owner, managerId, 'SUI', amount);
    const data = prepared.transaction.getData();
    const pureInputs = data.inputs.flatMap((input) => (input.Pure ? [input.Pure.bytes] : []));

    expect(prepared.action).toBe('withdraw');
    expect(prepared.amount).toBe(amount);
    expect(JSON.stringify(data)).toContain('"function":"withdraw"');
    expect(data.commands.at(-1)?.TransferObjects).toBeDefined();
    expect(pureInputs).toContain(bcs.U64.serialize(amount).toBase64());
    expect(pureInputs).toContain(bcs.Address.serialize(owner).toBase64());
  });

  it('rejects withdrawals beyond available manager balance or when simulation detects locked funds', async () => {
    const insufficient = fixture();
    vi.spyOn(insufficient.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(insufficient.core, 'simulateTransaction')
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce(simulatedBalance(999n) as never);
    vi.spyOn(insufficient.core, 'getBalance').mockResolvedValue(
      balanceSnapshot(1_000_000_000n) as never,
    );
    await expect(
      prepareBalanceManagerWithdrawal(insufficient, owner, managerId, 'DBUSDC', 1000n),
    ).rejects.toThrow('không có đủ số dư có thể rút');

    const locked = fixture();
    vi.spyOn(locked.core, 'getObject').mockResolvedValue(managerObject() as never);
    vi.spyOn(locked.core, 'simulateTransaction')
      .mockResolvedValueOnce(simulatedAddress(owner) as never)
      .mockResolvedValueOnce(simulatedBalance(1000n) as never)
      .mockResolvedValueOnce(simulatedFailure() as never);
    mockTransactionResolution(locked);
    vi.spyOn(locked.core, 'getBalance').mockResolvedValue(balanceSnapshot(1_000_000_000n) as never);
    await expect(
      prepareBalanceManagerWithdrawal(locked, owner, managerId, 'DBUSDC', 1000n),
    ).rejects.toThrow('Mô phỏng rút thất bại');
  });

  it('rejects coins outside the current Testnet allowlist', async () => {
    const client = fixture();
    await expect(
      prepareBalanceManagerDeposit(
        client,
        owner,
        managerId,
        'UNLISTED' as BalanceManagerCoinKey,
        1n,
      ),
    ).rejects.toThrow('Coin chưa được cho phép');
  });
});
