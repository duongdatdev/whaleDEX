import {
  accountManagersSchema,
  accountWalletSchema,
  accountPortfolioSchema,
} from '@whaledex/shared';
import { readAccountApi } from './account-read-client';
import {
  Account,
  deepbook,
  Order,
  OrderType,
  SelfMatchingOptions,
  testnetPackageIds,
} from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { coinWithBalance, Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';
import { formatUnits, parseUnits } from './amounts';
import { verifyBalanceManager } from './balance-manager';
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
  assertTestnet(client);
  try {
    const data = await readAccountApi(
      normalizeSuiAddress(owner) + '/managers',
      accountManagersSchema,
    );
    if (data.managers.some((row) => row.owner !== normalizeSuiAddress(owner)))
      throw new Error('Owner mismatch');
    return data.managers.map((row) => row.id);
  } catch {
    /* Read-only RPC fallback when the API is unavailable. */
  }
  await verifyMarket(client);
  return adapter(client, owner).getBalanceManagerIds(owner);
}

async function verifyManager(client: SuiGrpcClient, owner: string, manager: string) {
  const verified = await verifyBalanceManager(client, owner, manager);
  return adapter(client, verified.owner, verified.id);
}

export async function readTradingAccount(client: SuiGrpcClient, owner: string, manager: string) {
  assertTestnet(client);
  try {
    const [wallet, portfolio] = await Promise.all([
      readAccountApi(normalizeSuiAddress(owner) + '/balances', accountWalletSchema),
      readAccountApi(
        normalizeSuiAddress(owner) + '/managers/' + normalizeSuiAddress(manager) + '/balances',
        accountPortfolioSchema,
      ),
    ]);
    if (
      wallet.owner !== normalizeSuiAddress(owner) ||
      portfolio.owner !== normalizeSuiAddress(owner) ||
      portfolio.managerId !== normalizeSuiAddress(manager) ||
      wallet.balances.some(
        (row) => TRADING_COINS.find((coin) => coin.symbol === row.symbol)?.type !== row.coinType,
      )
    )
      throw new Error('Account mismatch');
    const convert = (values: typeof portfolio.available) => ({
      SUI: BigInt(values.SUI),
      DBUSDC: BigInt(values.DBUSDC),
      DEEP: BigInt(values.DEEP),
    });
    return {
      owner,
      manager,
      wallet: TRADING_COINS.map((coin) =>
        BigInt(wallet.balances.find((row) => row.symbol === coin.symbol)!.raw),
      ),
      available: convert(portfolio.available),
      locked: convert(portfolio.locked),
      settled: convert(portfolio.settled),
      exists: portfolio.exists,
      updatedAt: portfolio.updatedAt,
    };
  } catch {
    /* Read-only RPC fallback when the API is unavailable. */
  }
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

export class OrderFundingError extends Error {
  constructor(
    message: string,
    readonly kind: 'input' | 'fee' | 'gas',
    readonly canDeposit = false,
  ) {
    super(message);
  }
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
    throw new OrderFundingError('Cần ít nhất 0,1 SUI trong ví để dự phòng gas.', 'gas');
  const bytes = await tx.build({ client });
  const result = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true, commandResults: true },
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
    commandResults: result.commandResults,
  };
}

// DeepBook prices use 1e9 * quote scalar / base scalar: SUI/DBUSDC has six decimals.
export const PRICE_DECIMALS = 6;
export type LimitOrderInput = {
  side: 'buy' | 'sell';
  price: string;
  quantity: string;
  postOnly: boolean;
  hours: 1 | 24 | 168;
};
type MarketOrderInput = Pick<LimitOrderInput, 'side' | 'quantity'> & { slippageBps: number };
export type LimitOrderIntent = {
  owner: string;
  manager: string;
  side: 'buy' | 'sell';
  price: bigint;
  quantity: bigint;
  postOnly: boolean;
  expiration: number;
  clientOrderId: string;
  immediate?: boolean;
};
export type BookRules = { tick: bigint; lot: bigint; minimum: bigint };

export function validateLimitOrder(input: LimitOrderInput, rules: BookRules) {
  const price = parseUnits(input.price, PRICE_DECIMALS);
  const quantity = parseUnits(input.quantity, MARKET.base.decimals);
  if (
    !['buy', 'sell'].includes(input.side) ||
    ![1, 24, 168].includes(input.hours) ||
    typeof input.postOnly !== 'boolean'
  )
    throw new Error('Chiều lệnh, loại lệnh hoặc thời hạn không hợp lệ.');
  if (price >= 1n << 63n || rules.tick <= 0n || price % rules.tick !== 0n)
    throw new Error('Giá không khớp tick size hoặc vượt giới hạn DeepBook.');
  if (rules.lot <= 0n || quantity < rules.minimum || quantity % rules.lot !== 0n)
    throw new Error('Số lượng không khớp lot size hoặc nhỏ hơn minimum size.');
  const quoteAmount = (price * quantity + 999999999n) / 1000000000n;
  if (quoteAmount <= 0n || quoteAmount > 18446744073709551615n)
    throw new Error('Giá trị lệnh DBUSDC ngoài giới hạn.');
  return { price, quantity, quoteAmount };
}

export function protectedMarketPrice(
  best: bigint,
  tick: bigint,
  bps: number,
  side: 'buy' | 'sell',
) {
  if (best <= 0n || tick <= 0n || ![10, 50, 100].includes(bps))
    throw new Error('Giá hoặc mức trượt giá không hợp lệ.');
  const denominator = 10000n * tick;
  const scaled = best * (10000n + BigInt(side === 'buy' ? bps : -bps));
  return ((side === 'sell' ? scaled + denominator - 1n : scaled) / denominator) * tick;
}

export function buildLimitOrder(client: SuiGrpcClient, intent: LimitOrderIntent) {
  const db = adapter(client, intent.owner, intent.manager);
  const tx = new Transaction();
  tx.setSender(intent.owner);
  tx.setGasBudget(GAS_BUDGET);
  tx.add(
    db.deepBook.placeLimitOrder({
      poolKey: MARKET.key,
      balanceManagerKey: MANAGER_KEY,
      clientOrderId: intent.clientOrderId,
      price: intent.price,
      quantity: intent.quantity,
      isBid: intent.side === 'buy',
      expiration: intent.expiration,
      orderType: intent.immediate
        ? OrderType.IMMEDIATE_OR_CANCEL
        : intent.postOnly
          ? OrderType.POST_ONLY
          : OrderType.NO_RESTRICTION,
      selfMatchingOption: SelfMatchingOptions.CANCEL_TAKER,
      payWithDeep: true,
    }),
  );
  // Inspect the simulated resting order: POST_ONLY can succeed as a transaction without placing an order.
  if (intent.postOnly) tx.add(db.deepBook.getAccountOrderDetails(MARKET.key, MANAGER_KEY));
  return tx;
}

export async function prepareLimitOrder(
  client: SuiGrpcClient,
  owner: string,
  manager: string,
  input: LimitOrderInput | MarketOrderInput,
) {
  const immediate = 'slippageBps' in input;
  const account = await readTradingAccount(client, owner, manager);
  const db = adapter(client, owner, manager);
  const tx = new Transaction();
  tx.setSender(owner);
  tx.add(db.deepBook.poolBookParams(MARKET.key));
  if (immediate) tx.add(db.deepBook.getLevel2TicksFromMid(MARKET.key, 8));
  const rulesResult = await simulateReads(client, tx);
  const params = rulesResult[0]!.returnValues.map((v) => BigInt(bcs.U64.parse(v.bcs)));
  const rules = { tick: params[0]!, lot: params[1]!, minimum: params[2]! };
  const orderInput: LimitOrderInput = immediate
    ? (() => {
        const values = rulesResult[1]?.returnValues;
        const level = values?.[input.side === 'buy' ? 2 : 0];
        const prices = level ? bcs.vector(bcs.u64()).parse(level.bcs).map(BigInt) : [];
        const best = prices.reduce(
          (current, price) =>
            current === 0n || (input.side === 'buy' ? price < current : price > current)
              ? price
              : current,
          0n,
        );
        if (!best) throw new Error('Không có thanh khoản ở phía đối ứng của sổ lệnh.');
        return {
          side: input.side,
          quantity: input.quantity,
          price: formatUnits(
            protectedMarketPrice(best, rules.tick, input.slippageBps, input.side),
            PRICE_DECIMALS,
          ),
          postOnly: false,
          hours: 1,
        };
      })()
    : input;
  const { price, quantity, quoteAmount } = validateLimitOrder(orderInput, rules);
  const feesTx = new Transaction();
  feesTx.setSender(owner);
  feesTx.add(db.deepBook.getOrderDeepRequired(MARKET.key, quantity, price));
  const fees = (await simulateReads(client, feesTx))[0]!.returnValues.map((v) =>
    BigInt(bcs.U64.parse(v.bcs)),
  );
  const deepFee = immediate
    ? fees[0]!
    : orderInput.postOnly
      ? fees[1]!
      : fees[0]! > fees[1]!
        ? fees[0]!
        : fees[1]!;
  const buying = input.side === 'buy';
  const inputBalance = buying ? account.available.DBUSDC : account.available.SUI;
  const required = buying ? quoteAmount : quantity;
  if (inputBalance < required)
    throw new OrderFundingError(
      'Thiếu tiền khả dụng trong BalanceManager. Nạp token hoặc rút phần đã quyết toán trước.',
      'input',
      (buying ? account.wallet[1]! : account.wallet[0]! - GAS_BUDGET) >= required - inputBalance,
    );
  if (account.available.DEEP < deepFee)
    throw new OrderFundingError(
      'Thiếu DEEP trong BalanceManager để dự phòng phí. Nạp thêm DEEP.',
      'fee',
      account.wallet[2]! >= deepFee - account.available.DEEP,
    );
  const intent: LimitOrderIntent = {
    owner,
    manager,
    side: input.side,
    price,
    quantity,
    postOnly: orderInput.postOnly,
    immediate,
    expiration: Date.now() + (immediate ? QUOTE_TTL : orderInput.hours * 3600000),
    clientOrderId: crypto.getRandomValues(new BigUint64Array(1))[0]!.toString(),
  };
  const prepared = await prepareTradingTransaction(
    client,
    owner,
    buildLimitOrder(client, intent),
    `${input.side === 'buy' ? 'Mua' : 'Bán'} SUI · ${immediate ? 'Market' : orderInput.postOnly ? 'Post-only' : 'Limit'}`,
  );
  if (orderInput.postOnly) {
    const value = prepared.commandResults?.at(-1)?.returnValues[0];
    if (
      !value ||
      !bcs
        .vector(Order)
        .parse(value.bcs)
        .some(
          (order) =>
            order.client_order_id === intent.clientOrderId &&
            normalizeSuiAddress(order.balance_manager_id) === normalizeSuiAddress(manager),
        )
    )
      throw new Error(
        'Post-only không tạo lệnh chờ trong mô phỏng. Giá có thể khớp ngay hoặc trùng lệnh của bạn; hãy đổi giá.',
      );
  }
  return {
    ...prepared,
    expiresAt: Math.min(prepared.expiresAt, intent.expiration),
    intent,
    rules,
    quoteAmount,
    deepFee,
  };
}

export async function readOpenOrders(client: SuiGrpcClient, owner: string, manager: string) {
  await verifyMarket(client);
  const db = await verifyManager(client, owner, manager);
  const tx = new Transaction();
  tx.setSender(owner);
  tx.add(db.deepBook.getAccountOrderDetails(MARKET.key, MANAGER_KEY));
  const values = await simulateReads(client, tx);
  const orders = bcs
    .vector(Order)
    .parse(values[0]!.returnValues[0]!.bcs)
    .map((order) => {
      if (normalizeSuiAddress(order.balance_manager_id) !== normalizeSuiAddress(manager))
        throw new Error('Lệnh không thuộc BalanceManager đang chọn.');
      const id = BigInt(order.order_id);
      const quantity = BigInt(order.quantity);
      const filled = BigInt(order.filled_quantity);
      if (filled > quantity) throw new Error('Số lượng khớp không hợp lệ. Làm mới dữ liệu.');
      return {
        id: order.order_id,
        clientOrderId: order.client_order_id,
        side: id >> 127n === 0n ? ('buy' as const) : ('sell' as const),
        price: (id >> 64n) & ((1n << 63n) - 1n),
        quantity,
        filled,
        remaining: quantity - filled,
        expiration: Number(order.expire_timestamp),
      };
    });
  return { owner, manager, orders, updatedAt: Date.now() };
}
export type OpenOrder = Awaited<ReturnType<typeof readOpenOrders>>['orders'][number];

export function buildCancelOrder(
  client: SuiGrpcClient,
  owner: string,
  manager: string,
  orderId: string,
) {
  if (!/^\d+$/.test(orderId) || BigInt(orderId) <= 0n || BigInt(orderId) >= 1n << 128n)
    throw new Error('Order ID không hợp lệ.');
  const db = adapter(client, owner, manager);
  const tx = new Transaction();
  tx.setSender(owner);
  tx.setGasBudget(GAS_BUDGET);
  tx.add(db.deepBook.cancelOrder(MARKET.key, MANAGER_KEY, orderId));
  tx.add(db.deepBook.withdrawSettledAmounts(MARKET.key, MANAGER_KEY));
  return tx;
}

export async function prepareCancelOrder(
  client: SuiGrpcClient,
  owner: string,
  manager: string,
  orderId: string,
) {
  const snapshot = await readOpenOrders(client, owner, manager);
  const order = snapshot.orders.find((order) => order.id === orderId);
  if (!order) throw new Error('Lệnh đã khớp, đã hủy hoặc không thuộc tài khoản. Làm mới lệnh mở.');
  const prepared = await prepareTradingTransaction(
    client,
    owner,
    buildCancelOrder(client, owner, manager, orderId),
    `Hủy lệnh ${orderId}`,
  );
  return { ...prepared, order, manager };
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
