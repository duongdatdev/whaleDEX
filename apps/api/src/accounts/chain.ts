import {
  Account,
  deepbook,
  testnetPackageIds,
  testnetCoins,
  testnetPools,
} from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import type { SuiClientTypes } from '@mysten/sui/client';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress, normalizeStructTag } from '@mysten/sui/utils';
const MANAGER_KEY = 'WHALEDEX_ACCOUNT';
export type VerifiedBalanceManager = {
  id: string;
  owner: string;
  network: 'testnet';
  packageOriginalId: string;
};
function assertTestnet(client: SuiGrpcClient) {
  if (client.network !== 'testnet') throw new Error('Testnet required');
}
function normalizeOwner(owner: string) {
  if (!isValidSuiAddress(owner)) throw new Error('Địa chỉ ví Sui không hợp lệ.');
  return normalizeSuiAddress(owner);
}

async function verifyTestnetPackage(client: SuiGrpcClient) {
  assertTestnet(client);
  const [{ response: service }, { response }] = await Promise.all([
    client.ledgerService.getServiceInfo({}),
    client.movePackageService.getPackage({ packageId: testnetPackageIds.DEEPBOOK_PACKAGE_ID }),
  ]);
  const deployed = response.package;
  if (
    service.chain !== 'testnet' ||
    !deployed?.storageId ||
    !deployed.originalId ||
    normalizeSuiAddress(deployed.storageId) !==
      normalizeSuiAddress(testnetPackageIds.DEEPBOOK_PACKAGE_ID)
  ) {
    throw new Error('DeepBook package không khớp deployment Sui Testnet trong SDK.');
  }
  return normalizeSuiAddress(deployed.originalId);
}

function firstReturnValue(
  result: SuiClientTypes.SimulateTransactionResult<{ commandResults: true }>,
) {
  if (result.$kind === 'FailedTransaction') {
    throw new Error('Không thể xác minh BalanceManager trên Testnet.');
  }
  const value = result.commandResults?.[0]?.returnValues?.[0]?.bcs;
  if (!value) throw new Error('DeepBook không trả dữ liệu BalanceManager hợp lệ.');
  return value;
}

async function verifyBalanceManagerWithPackage(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
  packageOriginalId: string,
): Promise<VerifiedBalanceManager> {
  const id = normalizeSuiAddress(managerId);
  const { object } = await client.core.getObject({ objectId: id });
  const expectedType = `${packageOriginalId}::balance_manager::BalanceManager`;
  if (!object.type || normalizeStructTag(object.type) !== normalizeStructTag(expectedType)) {
    throw new Error('Đối tượng không phải BalanceManager của DeepBook Testnet.');
  }
  if (object.owner.$kind !== 'Shared') {
    throw new Error('BalanceManager chưa được chia sẻ trên Sui Testnet.');
  }

  const clientWithDeepBook = client.$extend(
    deepbook({ address: owner, balanceManagers: { [MANAGER_KEY]: { address: id } } }),
  );
  const transaction = new Transaction();
  transaction.setSender(owner);
  clientWithDeepBook.deepbook.balanceManager.owner(MANAGER_KEY)(transaction);
  const result = await client.core.simulateTransaction({
    transaction,
    include: { commandResults: true },
  });
  const actualOwner = normalizeSuiAddress(bcs.Address.parse(firstReturnValue(result)));
  if (actualOwner !== owner) throw new Error('BalanceManager không thuộc ví hiện tại.');

  return { id, owner, network: 'testnet', packageOriginalId };
}

/** Find registry-listed managers, then verify their package, shared state, and Move owner. */
export async function findOwnedBalanceManagers(
  client: SuiGrpcClient,
  owner: string,
): Promise<VerifiedBalanceManager[]> {
  const account = normalizeOwner(owner);
  const packageOriginalId = await verifyTestnetPackage(client);
  const deepBookClient = client.$extend(deepbook({ address: account }));
  const ids = await deepBookClient.deepbook.getBalanceManagerIds(account);
  return Promise.all(
    [...new Set(ids.map((id) => normalizeSuiAddress(id)))].map((managerId) =>
      verifyBalanceManagerWithPackage(client, account, managerId, packageOriginalId),
    ),
  );
}

/** Reject managers owned by another account and return verified Testnet metadata. */
export async function verifyBalanceManager(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
) {
  const account = normalizeOwner(owner);
  const packageOriginalId = await verifyTestnetPackage(client);
  return verifyBalanceManagerWithPackage(client, account, managerId, packageOriginalId);
}

export const accountCoins = ['SUI', 'DBUSDC', 'DEEP'] as const;
export async function readWalletBalances(client: SuiGrpcClient, ownerInput: string) {
  const owner = normalizeOwner(ownerInput);
  await verifyTestnetPackage(client);
  const balances = await Promise.all(
    accountCoins.map(async (symbol) => {
      const coin = testnetCoins[symbol]!;
      const { balance } = await client.core.getBalance({ owner, coinType: coin.type });
      const raw = balance.balance;
      if (!/^\d+$/.test(raw) || BigInt(raw) > (1n << 64n) - 1n) throw new Error('Invalid balance');
      return { symbol, coinType: coin.type, decimals: coin.scalar === 1e9 ? 9 : 6, raw };
    }),
  );
  return { network: 'testnet' as const, owner, updatedAt: Date.now(), balances };
}

const MARKET = {
  key: 'SUI_DBUSDC',
  pool: testnetPools.SUI_DBUSDC!.address,
  base: { type: testnetCoins.SUI!.type },
  quote: { type: testnetCoins.DBUSDC!.type },
};
type BalanceManagerCoinKey = (typeof accountCoins)[number];
type BalanceManagerPortfolioSnapshot = {
  owner: string;
  managerId: string;
  updatedAt: number;
  available: Record<BalanceManagerCoinKey, bigint>;
  locked: Record<BalanceManagerCoinKey, bigint>;
  settled: Record<BalanceManagerCoinKey, bigint>;
};
/** Read exact raw-unit wallet-account, available, locked, and settled balances for the allowlisted pool. */
export async function readBalanceManagerPortfolio(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
): Promise<BalanceManagerPortfolioSnapshot> {
  const account = normalizeOwner(owner);
  const manager = await verifyBalanceManager(client, account, managerId);
  const managerClient = client.$extend(
    deepbook({
      address: account,
      balanceManagers: { [MANAGER_KEY]: { address: manager.id } },
    }),
  ).deepbook;
  const transaction = new Transaction();
  transaction.setSender(account);
  const coinKeys: BalanceManagerCoinKey[] = ['SUI', 'DBUSDC', 'DEEP'];
  for (const coinKey of coinKeys) {
    managerClient.balanceManager.checkManagerBalance(MANAGER_KEY, coinKey)(transaction);
  }
  transaction.moveCall({
    target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::pool::locked_balance`,
    typeArguments: [MARKET.base.type, MARKET.quote.type],
    arguments: [transaction.object(MARKET.pool), transaction.object(manager.id)],
  });
  transaction.moveCall({
    target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::pool::account`,
    typeArguments: [MARKET.base.type, MARKET.quote.type],
    arguments: [transaction.object(MARKET.pool), transaction.object(manager.id)],
  });

  const result = await client.core.simulateTransaction({
    transaction,
    include: { commandResults: true },
  });
  if (result.$kind === 'FailedTransaction') {
    throw new Error('Không đọc được số dư tài khoản giao dịch trên Testnet.');
  }
  const commands = result.commandResults;
  if (!commands || commands.length < 5) {
    throw new Error('DeepBook không trả đủ dữ liệu số dư tài khoản giao dịch.');
  }
  const readU64 = (commandIndex: number, returnIndex = 0) => {
    const bytes = commands[commandIndex]?.returnValues?.[returnIndex]?.bcs;
    if (!bytes) throw new Error('DeepBook trả dữ liệu số dư không hợp lệ.');
    return BigInt(bcs.U64.parse(bytes));
  };
  const accountBytes = commands[4]?.returnValues?.[0]?.bcs;
  if (!accountBytes) throw new Error('DeepBook không trả dữ liệu quyết toán hợp lệ.');
  const settled = Account.parse(accountBytes).settled_balances;

  return {
    owner: account,
    managerId: manager.id,
    updatedAt: Date.now(),
    available: {
      SUI: readU64(0),
      DBUSDC: readU64(1),
      DEEP: readU64(2),
    },
    locked: {
      SUI: readU64(3, 0),
      DBUSDC: readU64(3, 1),
      DEEP: readU64(3, 2),
    },
    settled: {
      SUI: BigInt(settled.base),
      DBUSDC: BigInt(settled.quote),
      DEEP: BigInt(settled.deep),
    },
  };
}
