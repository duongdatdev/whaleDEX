import {
  accountAssetSymbols,
  accountManagersSchema,
  accountPortfolioSchema,
  type AccountAssetSymbol,
} from '@whaledex/shared';
import { readAccountApi } from './account-read-client';
import { Account, deepbook, testnetCoins, testnetPackageIds } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import type { SuiClientTypes } from '@mysten/sui/client';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { coinWithBalance, Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress, normalizeStructTag } from '@mysten/sui/utils';
import { assertTestnet, GAS_BUDGET, MARKET } from './deepbook';

const MANAGER_KEY = 'WHALEDEX_ACCOUNT';

const capabilityTypes = {
  trade: {
    typeName: 'TradeCap',
    bcs: bcs.struct('TradeCap', { id: bcs.Address, balance_manager_id: bcs.Address }),
  },
  deposit: {
    typeName: 'DepositCap',
    bcs: bcs.struct('DepositCap', { id: bcs.Address, balance_manager_id: bcs.Address }),
  },
  withdraw: {
    typeName: 'WithdrawCap',
    bcs: bcs.struct('WithdrawCap', { id: bcs.Address, balance_manager_id: bcs.Address }),
  },
} as const;

const balanceManagerCoinTypes = Object.fromEntries(
  accountAssetSymbols.map((symbol) => [symbol, testnetCoins[symbol]!.type]),
) as Record<AccountAssetSymbol, string>;
const MAX_U64 = (1n << 64n) - 1n;
const SUI_COIN_TYPE = balanceManagerCoinTypes.SUI;

export type BalanceManagerCapability = keyof typeof capabilityTypes;
export type VerifiedBalanceManager = {
  id: string;
  owner: string;
  network: 'testnet';
  packageOriginalId: string;
};
export type VerifiedManagerCapability = {
  id: string;
  managerId: string;
  owner: string;
  kind: BalanceManagerCapability;
};
export type BalanceManagerCoinKey = AccountAssetSymbol;
export type PreparedBalanceManagerOperation = {
  transaction: Transaction;
  digest: string;
  gasEstimate: bigint;
  action: 'deposit' | 'withdraw';
  owner: string;
  managerId: string;
  coinKey: BalanceManagerCoinKey;
  amount: bigint;
};
export type BalanceManagerPortfolioSnapshot = {
  owner: string;
  managerId: string;
  updatedAt: number;
  available: Record<BalanceManagerCoinKey, bigint>;
  locked: Partial<Record<BalanceManagerCoinKey, bigint>>;
  settled: Partial<Record<BalanceManagerCoinKey, bigint>>;
};

type BalanceManagerExecutionResult = {
  Transaction?: {
    effects?: {
      changedObjects?: Array<{ idOperation?: string; objectId?: string }>;
    };
    objectTypes?: Record<string, string>;
  };
};

function normalizeOwner(owner: string) {
  if (!isValidSuiAddress(owner)) throw new Error('Địa chỉ ví Sui không hợp lệ.');
  return normalizeSuiAddress(owner);
}

function addressOwner(owner: SuiClientTypes.ObjectOwner) {
  if (owner.$kind === 'AddressOwner') return owner.AddressOwner;
  if (owner.$kind === 'ConsensusAddressOwner') return owner.ConsensusAddressOwner.owner;
  return undefined;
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

/** Build a create-and-share transaction for the connected wallet to sign. Never signs here. */
export async function buildCreateBalanceManagerTransaction(client: SuiGrpcClient, owner: string) {
  const sender = normalizeOwner(owner);
  await verifyTestnetPackage(client);
  const deepBookClient = client.$extend(deepbook({ address: sender }));
  const transaction = new Transaction();
  transaction.setSender(sender);
  deepBookClient.deepbook.balanceManager.createAndShareBalanceManager()(transaction);
  return transaction;
}

/** Read the newly shared manager ID from the wallet's successful execution result. */
export async function extractCreatedBalanceManagerId(
  client: SuiGrpcClient,
  result: BalanceManagerExecutionResult,
) {
  const packageOriginalId = await verifyTestnetPackage(client);
  const expectedType = normalizeStructTag(
    `${normalizeSuiAddress(packageOriginalId)}::balance_manager::BalanceManager`,
  );
  const createdManager = result.Transaction?.effects?.changedObjects?.find((changedObject) => {
    if (changedObject.idOperation !== 'Created' || !changedObject.objectId) return false;
    const objectType = result.Transaction?.objectTypes?.[changedObject.objectId];
    return Boolean(objectType && normalizeStructTag(objectType) === expectedType);
  });
  if (!createdManager?.objectId) {
    throw new Error('Không tìm thấy BalanceManager mới trong kết quả giao dịch ví.');
  }
  return normalizeSuiAddress(createdManager.objectId);
}

/** Build a wallet-signed registry registration after verifying the shared manager belongs to it. */
export async function buildRegisterBalanceManagerTransaction(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
) {
  const account = normalizeOwner(owner);
  const manager = await verifyBalanceManager(client, account, managerId);
  const deepBookClient = client.$extend(
    deepbook({
      address: account,
      balanceManagers: { [MANAGER_KEY]: { address: manager.id } },
    }),
  );
  const transaction = new Transaction();
  transaction.setSender(account);
  deepBookClient.deepbook.balanceManager.registerBalanceManager(MANAGER_KEY)(transaction);
  return transaction;
}

/** Find registry-listed managers, then verify their package, shared state, and Move owner. */
export async function findOwnedBalanceManagers(
  client: SuiGrpcClient,
  owner: string,
): Promise<VerifiedBalanceManager[]> {
  const account = normalizeOwner(owner);
  assertTestnet(client);
  try {
    const data = await readAccountApi(account + '/managers', accountManagersSchema);
    if (data.managers.some((manager) => manager.owner !== account))
      throw new Error('Owner mismatch');
    return data.managers;
  } catch {
    /* Read-only RPC fallback when the API is unavailable. */
  }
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

/** Read exact raw-unit wallet-account, available, locked, and settled balances for the allowlisted pool. */
export async function readBalanceManagerPortfolio(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
): Promise<BalanceManagerPortfolioSnapshot> {
  const account = normalizeOwner(owner);
  assertTestnet(client);
  try {
    const data = await readAccountApi(
      account + '/managers/' + normalizeSuiAddress(managerId) + '/balances',
      accountPortfolioSchema,
    );
    if (data.owner !== account || data.managerId !== normalizeSuiAddress(managerId))
      throw new Error('Owner mismatch');
    if (accountAssetSymbols.some((symbol) => data.available[symbol] === undefined)) {
      throw new Error('API thiếu số dư coin trong BalanceManager.');
    }
    const available = Object.fromEntries(
      accountAssetSymbols.map((symbol) => [symbol, BigInt(data.available[symbol]!)]),
    ) as Record<BalanceManagerCoinKey, bigint>;
    const convertPoolBalances = (values: typeof data.locked) =>
      Object.fromEntries(
        (['SUI', 'DBUSDC', 'DEEP'] as const)
          .filter((symbol) => values[symbol] !== undefined)
          .map((symbol) => [symbol, BigInt(values[symbol]!)]),
      );
    return {
      ...data,
      available,
      locked: convertPoolBalances(data.locked),
      settled: convertPoolBalances(data.settled),
    };
  } catch {
    /* Read-only RPC fallback when the API is unavailable. */
  }
  const manager = await verifyBalanceManager(client, account, managerId);
  const managerClient = client.$extend(
    deepbook({
      address: account,
      balanceManagers: { [MANAGER_KEY]: { address: manager.id } },
    }),
  ).deepbook;
  const transaction = new Transaction();
  transaction.setSender(account);
  const coinKeys: BalanceManagerCoinKey[] = [...accountAssetSymbols];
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
  const lockedIndex = accountAssetSymbols.length;
  const settledIndex = lockedIndex + 1;
  if (!commands || commands.length < settledIndex + 1) {
    throw new Error('DeepBook không trả đủ dữ liệu số dư tài khoản giao dịch.');
  }
  const readU64 = (commandIndex: number, returnIndex = 0) => {
    const bytes = commands[commandIndex]?.returnValues?.[returnIndex]?.bcs;
    if (!bytes) throw new Error('DeepBook trả dữ liệu số dư không hợp lệ.');
    return BigInt(bcs.U64.parse(bytes));
  };
  const accountBytes = commands[settledIndex]?.returnValues?.[0]?.bcs;
  if (!accountBytes) throw new Error('DeepBook không trả dữ liệu quyết toán hợp lệ.');
  const settled = Account.parse(accountBytes).settled_balances;

  const available = Object.fromEntries(
    coinKeys.map((coinKey, index) => [coinKey, readU64(index)]),
  ) as Record<BalanceManagerCoinKey, bigint>;
  return {
    owner: account,
    managerId: manager.id,
    updatedAt: Date.now(),
    available,
    locked: {
      SUI: readU64(lockedIndex, 0),
      DBUSDC: readU64(lockedIndex, 1),
      DEEP: readU64(lockedIndex, 2),
    },
    settled: {
      SUI: BigInt(settled.base),
      DBUSDC: BigInt(settled.quote),
      DEEP: BigInt(settled.deep),
    },
  };
}

function getBalanceManagerCoinType(coinKey: BalanceManagerCoinKey) {
  const coinType = balanceManagerCoinTypes[coinKey];
  if (!coinType) throw new Error('Coin chưa được cho phép nạp/rút trên Testnet.');
  return coinType;
}

function assertU64Amount(amount: bigint) {
  if (typeof amount !== 'bigint' || amount <= 0n || amount > MAX_U64) {
    throw new Error('Số lượng phải là bigint dương trong giới hạn u64.');
  }
}

async function simulateBalanceManagerOperation(
  client: SuiGrpcClient,
  transaction: Transaction,
  operation: 'deposit' | 'withdraw',
  owner: string,
  managerId: string,
  coinKey: BalanceManagerCoinKey,
  amount: bigint,
): Promise<PreparedBalanceManagerOperation> {
  const bytes = await transaction.build({ client });
  const result = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (result.$kind === 'FailedTransaction') {
    throw new Error(
      `Mô phỏng ${operation === 'deposit' ? 'nạp' : 'rút'} thất bại; chưa thể yêu cầu ký.`,
    );
  }
  const costs = result.Transaction.effects?.gasUsed;
  if (!costs) throw new Error('Không đọc được ước tính gas của giao dịch.');
  const gasCost =
    BigInt(costs.computationCost) + BigInt(costs.storageCost) - BigInt(costs.storageRebate);
  const prepared = Transaction.from(bytes);
  return {
    transaction: prepared,
    digest: await prepared.getDigest(),
    gasEstimate: gasCost > 0n ? gasCost : 0n,
    action: operation,
    owner,
    managerId,
    coinKey,
    amount,
  };
}

async function readManagerCoinBalance(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
  coinType: string,
) {
  const transaction = new Transaction();
  transaction.setSender(owner);
  transaction.moveCall({
    target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::balance_manager::balance`,
    typeArguments: [coinType],
    arguments: [transaction.object(managerId)],
  });
  const result = await client.core.simulateTransaction({
    transaction,
    include: { commandResults: true },
  });
  if (result.$kind === 'FailedTransaction') {
    throw new Error('Không đọc được số dư coin trong BalanceManager.');
  }
  const value = result.commandResults?.[0]?.returnValues?.[0]?.bcs;
  if (!value) throw new Error('DeepBook không trả số dư BalanceManager hợp lệ.');
  return bcs.U64.parse(value);
}

/** Prepare, balance-check, and simulate a wallet-signed deposit using raw u64 units. */
export async function prepareBalanceManagerDeposit(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
  coinKey: BalanceManagerCoinKey,
  amount: bigint,
) {
  assertU64Amount(amount);
  const account = normalizeOwner(owner);
  const coinType = getBalanceManagerCoinType(coinKey);
  const manager = await verifyBalanceManager(client, account, managerId);
  const [{ balance: coinBalance }, gasBalance] = await Promise.all([
    client.core.getBalance({ owner: account, coinType }),
    coinType === SUI_COIN_TYPE
      ? Promise.resolve(null)
      : client.core.getBalance({ owner: account, coinType: SUI_COIN_TYPE }),
  ]);
  const availableCoin = BigInt(coinBalance.balance);
  const availableGas = gasBalance ? BigInt(gasBalance.balance.balance) : availableCoin;
  if (availableCoin < amount) throw new Error('Ví không đủ số dư coin để nạp vào BalanceManager.');
  if (
    availableGas < GAS_BUDGET ||
    (coinType === SUI_COIN_TYPE && availableGas < amount + GAS_BUDGET)
  ) {
    throw new Error('Thiếu SUI dự phòng gas (0,1 SUI), tính cả lượng SUI cần nạp nếu có.');
  }

  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  const coin = transaction.add(coinWithBalance({ type: coinType, balance: amount }));
  transaction.moveCall({
    target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::balance_manager::deposit`,
    typeArguments: [coinType],
    arguments: [transaction.object(manager.id), coin],
  });
  return simulateBalanceManagerOperation(
    client,
    transaction,
    'deposit',
    account,
    manager.id,
    coinKey,
    amount,
  );
}

/** Prepare a simulated withdrawal; the only permitted recipient is the verified owner. */
export async function prepareBalanceManagerWithdrawal(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
  coinKey: BalanceManagerCoinKey,
  amount: bigint,
) {
  assertU64Amount(amount);
  const account = normalizeOwner(owner);
  const coinType = getBalanceManagerCoinType(coinKey);
  const manager = await verifyBalanceManager(client, account, managerId);
  const [availableGas, managerBalance] = await Promise.all([
    client.core.getBalance({ owner: account, coinType: SUI_COIN_TYPE }),
    readManagerCoinBalance(client, account, manager.id, coinType),
  ]);
  if (BigInt(availableGas.balance.balance) < GAS_BUDGET) {
    throw new Error('Thiếu SUI dự phòng gas (0,1 SUI).');
  }
  if (BigInt(managerBalance) < amount) {
    throw new Error('BalanceManager không có đủ số dư có thể rút; lệnh có thể đang khóa tài sản.');
  }

  const transaction = new Transaction();
  transaction.setSender(account);
  transaction.setGasBudget(GAS_BUDGET);
  const coin = transaction.moveCall({
    target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::balance_manager::withdraw`,
    typeArguments: [coinType],
    arguments: [transaction.object(manager.id), transaction.pure.u64(amount)],
  });
  transaction.transferObjects([coin], account);
  return simulateBalanceManagerOperation(
    client,
    transaction,
    'withdraw',
    account,
    manager.id,
    coinKey,
    amount,
  );
}

/** Verify that an owned capability has the expected DeepBook type and targets this manager. */
export async function verifyBalanceManagerCapability(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
  capabilityId: string,
  kind: BalanceManagerCapability,
): Promise<VerifiedManagerCapability> {
  const account = normalizeOwner(owner);
  const manager = await verifyBalanceManager(client, account, managerId);
  const id = normalizeSuiAddress(capabilityId);
  const { object } = await client.core.getObject({
    objectId: id,
    include: { content: true },
  });
  const capabilityType = capabilityTypes[kind];
  const expectedType = `${manager.packageOriginalId}::balance_manager::${capabilityType.typeName}`;
  if (!object.type || normalizeStructTag(object.type) !== normalizeStructTag(expectedType)) {
    throw new Error('Capability không đúng loại DeepBook.');
  }
  const actualOwner = addressOwner(object.owner);
  if (!actualOwner || normalizeSuiAddress(actualOwner) !== account) {
    throw new Error('Capability không thuộc ví hiện tại.');
  }
  if (!object.content) throw new Error('Không thể đọc nội dung capability trên Testnet.');
  const capability = capabilityType.bcs.parse(object.content);
  if (normalizeSuiAddress(capability.balance_manager_id) !== manager.id) {
    throw new Error('Capability không thuộc BalanceManager đã chọn.');
  }
  return { id, managerId: manager.id, owner: account, kind };
}
