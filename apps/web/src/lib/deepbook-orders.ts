import { Account, deepbook, testnetPackageIds } from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { coinWithBalance, Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';
import { parseUnits } from './amounts';
import { assertTestnet, GAS_BUDGET, MARKET, QUOTE_TTL, verifyMarket } from './deepbook';

const PACKAGE = testnetPackageIds.DEEPBOOK_PACKAGE_ID;
const MANAGER_KEY = 'trading';
export const TRADING_COINS = [MARKET.base, MARKET.quote, MARKET.fee];
export type TradingCoin = (typeof TRADING_COINS)[number]['symbol'];
const ZERO_BALANCES = { SUI: 0n, DBUSDC: 0n, DEEP: 0n };

function adapter(client: SuiGrpcClient, owner: string, manager?: string) {
  assertTestnet(client);
  if (!isValidSuiAddress(owner) || (manager && !isValidSuiAddress(manager)))
    throw new Error('Địa chỉ ví hoặc BalanceManager không hợp lệ.');
  return client.$extend(
    deepbook({
      address: owner,
      balanceManagers: manager ? { [MANAGER_KEY]: { address: manager } } : {},
    }),
  ).deepbook;
}

async function simulateReads(client: SuiGrpcClient, tx: Transaction) {
  const result = await client.core.simulateTransaction({
    transaction: tx,
    include: { commandResults: true },
  });
  if (result.FailedTransaction || !result.commandResults)
    throw new Error('Không đọc được tài khoản DeepBook. Làm mới và thử lại.');
  return result.commandResults;
}

export async function readManagerIds(client: SuiGrpcClient, owner: string) {
  await verifyMarket(client);
  return adapter(client, owner).getBalanceManagerIds(owner);
}

async function verifyManager(client: SuiGrpcClient, owner: string, manager: string) {
  const db = adapter(client, owner, manager);
  const tx = new Transaction();
  tx.setSender(owner);
  tx.add(db.balanceManager.owner(MANAGER_KEY));
  const result = await simulateReads(client, tx);
  if (
    normalizeSuiAddress(bcs.Address.parse(result[0]!.returnValues[0]!.bcs)) !==
    normalizeSuiAddress(owner)
  )
    throw new Error('BalanceManager không thuộc ví đang kết nối.');
  return db;
}

export async function readTradingAccount(client: SuiGrpcClient, owner: string, manager: string) {
  await verifyMarket(client);
  const db = await verifyManager(client, owner, manager);
  const wallet = await Promise.all(
    TRADING_COINS.map(async (coin) => {
      const result = await client.core.getBalance({ owner, coinType: coin.type });
      return BigInt(result.balance.balance);
    }),
  );
  const exists = await db.accountExists(MARKET.key, MANAGER_KEY);
  const tx = new Transaction();
  tx.setSender(owner);
  TRADING_COINS.forEach((coin) =>
    tx.add(db.balanceManager.checkManagerBalance(MANAGER_KEY, coin.symbol)),
  );
  if (exists) {
    tx.add(db.deepBook.lockedBalance(MARKET.key, MANAGER_KEY));
    tx.add(db.deepBook.account(MARKET.key, MANAGER_KEY));
  }
  const values = await simulateReads(client, tx);
  const available = { ...ZERO_BALANCES };
  const locked = { ...ZERO_BALANCES };
  const settled = { ...ZERO_BALANCES };
  const account = exists ? Account.parse(values[4]!.returnValues[0]!.bcs) : undefined;
  TRADING_COINS.forEach((coin, index) => {
    available[coin.symbol] = BigInt(bcs.U64.parse(values[index]!.returnValues[0]!.bcs));
    if (exists) locked[coin.symbol] = BigInt(bcs.U64.parse(values[3]!.returnValues[index]!.bcs));
    if (account)
      settled[coin.symbol] = BigInt(
        account.settled_balances[(['base', 'quote', 'deep'] as const)[index]!],
      );
  });
  return { owner, manager, wallet, available, locked, settled, exists, updatedAt: Date.now() };
}
export type TradingAccount = Awaited<ReturnType<typeof readTradingAccount>>;

export type AccountAction =
  | { kind: 'create' }
  | { kind: 'deposit' | 'withdraw'; manager: string; coin: TradingCoin; amount: string };

export function buildAccountAction(
  client: SuiGrpcClient,
  owner: string,
  action: AccountAction,
  settle = false,
) {
  const db = adapter(client, owner, action.kind === 'create' ? undefined : action.manager);
  const tx = new Transaction();
  tx.setSender(owner);
  tx.setGasBudget(GAS_BUDGET);
  if (action.kind === 'create') {
    const manager = tx.add(db.balanceManager.createBalanceManagerWithOwner(owner));
    tx.moveCall({
      target: `${PACKAGE}::balance_manager::register_balance_manager`,
      arguments: [manager, tx.object(testnetPackageIds.REGISTRY_ID)],
    });
    tx.add(db.balanceManager.shareBalanceManager(manager));
  } else {
    const coin = TRADING_COINS.find((coin) => coin.symbol === action.coin);
    if (!coin) throw new Error('Coin không thuộc allowlist.');
    const amount = parseUnits(action.amount, coin.decimals);
    if (action.kind === 'deposit') {
      // The SDK deposit wrapper accepts number; pass raw bigint via the same Move entry point.
      tx.moveCall({
        target: `${PACKAGE}::balance_manager::deposit`,
        typeArguments: [coin.type],
        arguments: [
          tx.object(action.manager),
          coinWithBalance({ type: coin.type, balance: amount })(tx),
        ],
      });
    } else {
      if (settle) tx.add(db.deepBook.withdrawSettledAmounts(MARKET.key, MANAGER_KEY));
      const withdrawn = tx.moveCall({
        target: `${PACKAGE}::balance_manager::withdraw`,
        typeArguments: [coin.type],
        arguments: [tx.object(action.manager), tx.pure.u64(amount)],
      });
      tx.transferObjects([withdrawn], owner);
    }
  }
  return tx;
}

export async function prepareTradingTransaction(
  client: SuiGrpcClient,
  owner: string,
  tx: Transaction,
  action: string,
) {
  assertTestnet(client);
  const gas = await client.core.getBalance({ owner });
  if (BigInt(gas.balance.balance) < GAS_BUDGET)
    throw new Error('Cần ít nhất 0,1 SUI trong ví để dự phòng gas.');
  const bytes = await tx.build({ client });
  const result = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (result.FailedTransaction || !result.Transaction.effects)
    throw new Error('Mô phỏng thất bại. Làm mới số dư, kiểm tra điều kiện lệnh và thử lại.');
  const costs = result.Transaction.effects.gasUsed;
  const gasEstimate =
    BigInt(costs.computationCost) + BigInt(costs.storageCost) - BigInt(costs.storageRebate);
  const transaction = Transaction.from(bytes);
  return {
    transaction,
    digest: await transaction.getDigest(),
    owner,
    action,
    gasEstimate: gasEstimate > 0n ? gasEstimate : 0n,
    expiresAt: Date.now() + QUOTE_TTL,
  };
}

export async function prepareAccountAction(
  client: SuiGrpcClient,
  owner: string,
  action: AccountAction,
) {
  await verifyMarket(client);
  let exists = false;
  if (action.kind !== 'create') {
    const account = await readTradingAccount(client, owner, action.manager);
    exists = account.exists;
    const coin = TRADING_COINS.find((coin) => coin.symbol === action.coin);
    if (!coin) throw new Error('Coin không thuộc allowlist.');
    const amount = parseUnits(action.amount, coin.decimals);
    if (action.kind === 'deposit') {
      const balance = account.wallet[TRADING_COINS.indexOf(coin)]!;
      if (amount + (coin.symbol === 'SUI' ? GAS_BUDGET : 0n) > balance)
        throw new Error('Không đủ số dư ví. Khi nạp SUI, giữ lại 0,1 SUI dự phòng gas.');
    } else if (amount > account.available[coin.symbol] + account.settled[coin.symbol])
      throw new Error('Không đủ số dư khả dụng và đã quyết toán. Hủy lệnh để mở khóa tài sản.');
  }
  const label =
    action.kind === 'create'
      ? 'Tạo tài khoản giao dịch'
      : action.kind === 'deposit'
        ? 'Nạp vào tài khoản'
        : 'Rút về ví';
  return prepareTradingTransaction(
    client,
    owner,
    buildAccountAction(client, owner, action, exists),
    label,
  );
}
