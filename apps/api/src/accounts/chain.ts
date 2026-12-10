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
import type { AccountHistoryMarket } from '@whaledex/shared';
export class ManagerOwnershipError extends Error {}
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
  if (actualOwner !== owner)
    throw new ManagerOwnershipError('BalanceManager không thuộc ví hiện tại.');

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

export const accountCoins = ['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC'] as const;
export async function readWalletBalances(client: SuiGrpcClient, ownerInput: string) {
  const owner = normalizeOwner(ownerInput);
  await verifyTestnetPackage(client);
  const balances = await Promise.all(
    accountCoins.map(async (symbol) => {
      const coin = testnetCoins[symbol]!;
      const { balance } = await client.core.getBalance({ owner, coinType: coin.type });
      const raw = balance.balance;
      if (!/^\d+$/.test(raw) || BigInt(raw) > (1n << 64n) - 1n) throw new Error('Invalid balance');
      return { symbol, coinType: coin.type, decimals: Math.log10(coin.scalar), raw };
    }),
  );
  return { network: 'testnet' as const, owner, updatedAt: Date.now(), balances };
}

const marketAssets = {
  SUI_DBUSDC: { base: 'SUI', quote: 'DBUSDC' },
  DEEP_SUI: { base: 'DEEP', quote: 'SUI' },
  DEEP_DBUSDC: { base: 'DEEP', quote: 'DBUSDC' },
  DBUSDT_DBUSDC: { base: 'DBUSDT', quote: 'DBUSDC' },
  WAL_SUI: { base: 'WAL', quote: 'SUI' },
  WAL_DBUSDC: { base: 'WAL', quote: 'DBUSDC' },
  DBTC_DBUSDC: { base: 'DBTC', quote: 'DBUSDC' },
} as const satisfies Record<
  AccountHistoryMarket,
  { base: keyof typeof testnetCoins; quote: keyof typeof testnetCoins }
>;
type AccountMarket = AccountHistoryMarket;
type BalanceManagerCoinKey = (typeof accountCoins)[number];
type BalanceManagerPortfolioSnapshot = {
  exists: boolean;
  owner: string;
  managerId: string;
  updatedAt: number;
  available: Pick<Record<BalanceManagerCoinKey, bigint>, 'SUI' | 'DBUSDC' | 'DEEP'> &
    Partial<Record<'DBUSDT' | 'WAL' | 'DBTC', bigint>>;
  locked: Pick<Record<BalanceManagerCoinKey, bigint>, 'SUI' | 'DBUSDC' | 'DEEP'> &
    Partial<Record<'DBUSDT' | 'WAL' | 'DBTC', bigint>>;
  settled: Pick<Record<BalanceManagerCoinKey, bigint>, 'SUI' | 'DBUSDC' | 'DEEP'> &
    Partial<Record<'DBUSDT' | 'WAL' | 'DBTC', bigint>>;
};
/** Read exact raw-unit wallet-account, available, locked, and settled balances for the allowlisted pool. */
export async function readBalanceManagerPortfolio(
  client: SuiGrpcClient,
  owner: string,
  managerId: string,
  market: AccountMarket = 'SUI_DBUSDC',
): Promise<BalanceManagerPortfolioSnapshot> {
  const account = normalizeOwner(owner);
  const [manager] = await Promise.all([
    verifyBalanceManager(client, account, managerId),
    verifyMarket(client, market),
  ]);
  const managerClient = client.$extend(
    deepbook({
      address: account,
      balanceManagers: { [MANAGER_KEY]: { address: manager.id } },
    }),
  ).deepbook;
  const exists = await managerClient.accountExists(market, MANAGER_KEY);
  const transaction = new Transaction();
  transaction.setSender(account);
  const coinKeys: BalanceManagerCoinKey[] = [...accountCoins];
  for (const coinKey of coinKeys) {
    managerClient.balanceManager.checkManagerBalance(MANAGER_KEY, coinKey)(transaction);
  }
  if (exists) {
    const { base, quote } = marketAssets[market];
    const typeArguments = [testnetCoins[base]!.type, testnetCoins[quote]!.type];
    const args = [
      transaction.object(testnetPools[market]!.address),
      transaction.object(manager.id),
    ];
    transaction.moveCall({
      target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::pool::locked_balance`,
      typeArguments,
      arguments: args,
    });
    transaction.moveCall({
      target: `${testnetPackageIds.DEEPBOOK_PACKAGE_ID}::pool::account`,
      typeArguments,
      arguments: args,
    });
  }

  const result = await client.core.simulateTransaction({
    transaction,
    include: { commandResults: true },
  });
  if (result.$kind === 'FailedTransaction') {
    throw new Error('Không đọc được số dư tài khoản giao dịch trên Testnet.');
  }
  const commands = result.commandResults;
  if (!commands || commands.length < (exists ? accountCoins.length + 2 : accountCoins.length)) {
    throw new Error('DeepBook không trả đủ dữ liệu số dư tài khoản giao dịch.');
  }
  const readU64 = (commandIndex: number, returnIndex = 0) => {
    const bytes = commands[commandIndex]?.returnValues?.[returnIndex]?.bcs;
    if (!bytes) throw new Error('DeepBook trả dữ liệu số dư không hợp lệ.');
    return BigInt(bcs.U64.parse(bytes));
  };
  const accountBytes = commands[accountCoins.length + 1]?.returnValues?.[0]?.bcs;
  if (exists && !accountBytes) throw new Error('DeepBook không trả dữ liệu quyết toán hợp lệ.');
  const settled = accountBytes
    ? Account.parse(accountBytes).settled_balances
    : { base: '0', quote: '0', deep: '0' };
  const { base, quote } = marketAssets[market];
  const lockedBalances: Record<BalanceManagerCoinKey, bigint> = Object.fromEntries(
    accountCoins.map((coin) => [coin, 0n]),
  ) as Record<BalanceManagerCoinKey, bigint>;
  const settledBalances: Record<BalanceManagerCoinKey, bigint> = Object.fromEntries(
    accountCoins.map((coin) => [coin, 0n]),
  ) as Record<BalanceManagerCoinKey, bigint>;
  if (exists) {
    lockedBalances[base] += readU64(3, 0);
    lockedBalances[quote] += readU64(3, 1);
    lockedBalances.DEEP += readU64(3, 2);
  }
  settledBalances[base] += BigInt(settled.base);
  settledBalances[quote] += BigInt(settled.quote);
  settledBalances.DEEP += BigInt(settled.deep);

  return {
    owner: account,
    managerId: manager.id,
    exists,
    updatedAt: Date.now(),
    available: {
      SUI: readU64(0),
      DBUSDC: readU64(1),
      DEEP: readU64(2),
      DBUSDT: readU64(3),
      WAL: readU64(4),
      DBTC: readU64(5),
    },
    locked: lockedBalances,
    settled: settledBalances,
  };
}

const U128_MAX = (1n << 128n) - 1n;
const ORDER_PRICE_MASK = (1n << 63n) - 1n;
export type OpenOrderSide = 'buy' | 'sell';
export type OpenOrderStatus = 'open' | 'partially-filled' | 'filled';

export type OpenOrderSnapshot = {
  orderId: string;
  clientOrderId: bigint;
  managerId: string;
  side: OpenOrderSide;
  price: bigint;
  quantity: bigint;
  filledQuantity: bigint;
  remainingQuantity: bigint;
  feeIsDeep: boolean;
  statusCode: number;
  expiration: bigint;
  status: OpenOrderStatus;
};

function normalizeOrderId(orderId: string) {
  if (!/^\d+$/.test(orderId)) throw new Error('Order ID phải là chuỗi số nguyên không âm.');
  const id = BigInt(orderId);
  if (id > U128_MAX) throw new Error('Order ID vượt giới hạn u128.');
  return id.toString();
}

/** Read exact Testnet order amounts for the selected, owner-verified BalanceManager. */
export async function readOpenOrders(
  client: SuiGrpcClient,
  ownerInput: string,
  managerIdInput: string,
  market: AccountMarket = 'SUI_DBUSDC',
): Promise<OpenOrderSnapshot[]> {
  const owner = normalizeOwner(ownerInput);
  const [, manager] = await Promise.all([
    verifyMarket(client, market),
    verifyBalanceManager(client, owner, managerIdInput),
  ]);
  if (manager.owner !== owner) throw new Error('BalanceManager không thuộc ví hiện tại.');

  const managerId = normalizeSuiAddress(manager.id);
  const deepBook = client.$extend(
    deepbook({ address: owner, balanceManagers: { [MANAGER_KEY]: { address: managerId } } }),
  ).deepbook;
  const orderIds = [...new Set(await deepBook.accountOpenOrders(market, MANAGER_KEY))];
  if (orderIds.length === 0) return [];

  const orders = await deepBook.getOrders(market, orderIds);
  if (!orders || orders.length !== orderIds.length) {
    throw new Error('Không đọc đủ chi tiết open order từ pool được chọn.');
  }

  const byId = new Map(orders.map((order) => [BigInt(order.order_id).toString(), order]));
  return orderIds.map((rawId) => {
    const orderId = normalizeOrderId(rawId);
    const order = byId.get(orderId);
    if (!order) throw new Error('Pool trả về chi tiết order không khớp danh sách open order.');
    if (normalizeSuiAddress(order.balance_manager_id) !== managerId) {
      throw new Error('Order không thuộc BalanceManager đã xác minh.');
    }

    const quantity = BigInt(order.quantity);
    const filledQuantity = BigInt(order.filled_quantity);
    if (filledQuantity > quantity) throw new Error('Pool trả về filled quantity không hợp lệ.');
    const remainingQuantity = quantity - filledQuantity;
    const encodedId = BigInt(order.order_id);
    const price = (encodedId >> 64n) & ORDER_PRICE_MASK;

    return {
      orderId,
      clientOrderId: BigInt(order.client_order_id),
      managerId,
      side: encodedId >> 127n === 0n ? 'buy' : 'sell',
      price,
      quantity,
      filledQuantity,
      remainingQuantity,
      feeIsDeep: order.fee_is_deep,
      statusCode: order.status,
      expiration: BigInt(order.expire_timestamp),
      status:
        remainingQuantity === 0n ? 'filled' : filledQuantity > 0n ? 'partially-filled' : 'open',
    };
  });
}

async function verifyMarket(client: SuiGrpcClient, market: AccountMarket) {
  await verifyTestnetPackage(client);
  const db = client.$extend(deepbook({ address: '0x1' })).deepbook;
  const { base, quote } = marketAssets[market];
  const pool = await db.getPoolIdByAssets(testnetCoins[base]!.type, testnetCoins[quote]!.type);
  if (normalizeSuiAddress(pool) !== normalizeSuiAddress(testnetPools[market]!.address))
    throw new Error('Pool mismatch');
  return db;
}
