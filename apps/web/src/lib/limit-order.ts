import {
  deepbook,
  FLOAT_SCALAR,
  MAX_TIMESTAMP,
  OrderType,
  SelfMatchingOptions,
} from '@mysten/deepbook-v3';
import { bcs } from '@mysten/sui/bcs';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';
import { formatUnits, parseUnits } from './amounts';
import { MARKET, verifyMarket } from './deepbook';
import { readBalanceManagerPortfolio } from './balance-manager';

const MANAGER_KEY = 'WHALEDEX_ACCOUNT';
const ORDER_GAS_BUDGET = 250_000_000n;
const U64_MAX = (1n << 64n) - 1n;
const BASE_UNIT = 10n ** BigInt(MARKET.base.decimals);

export type LimitOrderTimeInForce = 'GTC' | 'IOC' | 'FOK' | 'POST_ONLY';
export type LimitOrderSide = 'buy' | 'sell';

const ORDER_TYPES: Record<LimitOrderTimeInForce, OrderType> = {
  GTC: OrderType.NO_RESTRICTION,
  IOC: OrderType.IMMEDIATE_OR_CANCEL,
  FOK: OrderType.FILL_OR_KILL,
  POST_ONLY: OrderType.POST_ONLY,
};

export type LimitOrderRequest = {
  owner: string;
  managerId: string;
  side: LimitOrderSide;
  price: string;
  quantity: string;
  clientOrderId: string;
  timeInForce: LimitOrderTimeInForce;
  /** Absolute Unix time in milliseconds; omitted means no expiration. */
  expiration?: bigint;
};

export type PreparedLimitOrder = {
  transaction: Transaction;
  digest: string;
  gasEstimate: bigint;
  owner: string;
  managerId: string;
  side: LimitOrderSide;
  price: bigint;
  quantity: bigint;
  clientOrderId: string;
  timeInForce: LimitOrderTimeInForce;
  expiration: bigint;
  takerFeeRate: bigint;
  makerFeeRate: bigint;
  minimumDeepStake: bigint;
};

type CommandSimulationResult = {
  $kind: string;
  commandResults?: Array<{ returnValues?: Array<{ bcs: Uint8Array }> }>;
};

function decodeU64s(result: CommandSimulationResult, commandIndex: number, count: number) {
  if (result.$kind === 'FailedTransaction') {
    throw new Error('Không đọc được thông số lệnh của pool SUI/DBUSDC trên Testnet.');
  }
  const values = result.commandResults?.[commandIndex]?.returnValues;
  if (!values || values.length < count) {
    throw new Error('Pool không trả đủ thông số lệnh để kiểm tra.');
  }
  return values.slice(0, count).map((value) => BigInt(bcs.U64.parse(value.bcs)));
}

function validateClientOrderId(value: string) {
  if (!/^\d+$/.test(value)) throw new Error('Client order ID phải là chuỗi số nguyên không âm.');
  const id = BigInt(value);
  if (id > U64_MAX) throw new Error('Client order ID vượt giới hạn u64.');
  return value;
}

function ceilDiv(numerator: bigint, denominator: bigint) {
  return (numerator + denominator - 1n) / denominator;
}

/** Prepare and simulate a Testnet limit order without signing it. */
export async function prepareLimitOrder(
  client: SuiGrpcClient,
  request: LimitOrderRequest,
): Promise<PreparedLimitOrder> {
  if (!isValidSuiAddress(request.owner)) throw new Error('Địa chỉ ví Sui không hợp lệ.');
  const owner = normalizeSuiAddress(request.owner);
  const clientOrderId = validateClientOrderId(request.clientOrderId);
  if (request.side !== 'buy' && request.side !== 'sell')
    throw new Error('Chiều lệnh không hợp lệ.');
  if (!Object.hasOwn(ORDER_TYPES, request.timeInForce)) {
    throw new Error('Time-in-force không được hỗ trợ.');
  }

  const price = parseUnits(request.price, MARKET.quote.decimals);
  const quantity = parseUnits(request.quantity, MARKET.base.decimals);
  const expiration = request.expiration ?? MAX_TIMESTAMP;
  if (expiration <= BigInt(Date.now()) || expiration > MAX_TIMESTAMP) {
    throw new Error('Thời hạn lệnh phải là thời điểm tương lai hợp lệ.');
  }

  await verifyMarket(client);
  const [portfolio, gasBalance] = await Promise.all([
    readBalanceManagerPortfolio(client, owner, request.managerId),
    client.core.getBalance({ owner }),
  ]);
  if (portfolio.owner !== owner || portfolio.managerId !== normalizeSuiAddress(request.managerId)) {
    throw new Error('BalanceManager đã đổi hoặc không thuộc ví hiện tại.');
  }
  if (BigInt(gasBalance.balance.balance) < ORDER_GAS_BUDGET) {
    throw new Error('Ví cần giữ ít nhất 0,25 SUI để dự phòng gas cho lệnh.');
  }

  const deepbookClient = client.$extend(
    deepbook({
      address: owner,
      balanceManagers: { [MANAGER_KEY]: { address: portfolio.managerId } },
    }),
  ).deepbook;
  const rulesAndFees = new Transaction();
  rulesAndFees.setSender(owner);
  rulesAndFees.add(deepbookClient.deepBook.poolBookParams(MARKET.key));
  rulesAndFees.add(deepbookClient.deepBook.poolTradeParams(MARKET.key));
  const rulesResult = await client.core.simulateTransaction({
    transaction: rulesAndFees,
    include: { commandResults: true },
  });
  const bookParams = decodeU64s(rulesResult, 0, 3);
  const feeParams = decodeU64s(rulesResult, 1, 3);
  const tickSize = bookParams[0]!;
  const lotSize = bookParams[1]!;
  const minimumSize = bookParams[2]!;
  const takerFeeRate = feeParams[0]!;
  const makerFeeRate = feeParams[1]!;
  const minimumDeepStake = feeParams[2]!;
  if (tickSize <= 0n || lotSize <= 0n || minimumSize <= 0n) {
    throw new Error('Pool trả về tick, lot hoặc minimum size không hợp lệ.');
  }
  if (price % tickSize !== 0n) {
    throw new Error(`Giá phải khớp tick size ${formatUnits(tickSize, MARKET.quote.decimals)}.`);
  }
  if (quantity < minimumSize || quantity % lotSize !== 0n) {
    throw new Error('Số lượng phải đạt minimum size và khớp lot size của pool.');
  }

  const requiredInput = request.side === 'sell' ? quantity : ceilDiv(price * quantity, BASE_UNIT);
  const availableInput =
    request.side === 'sell' ? portfolio.available.SUI : portfolio.available.DBUSDC;
  if (availableInput < requiredInput) {
    throw new Error(
      request.side === 'sell'
        ? 'BalanceManager không đủ SUI khả dụng cho lệnh bán.'
        : 'BalanceManager không đủ DBUSDC khả dụng cho giá trị lệnh mua.',
    );
  }

  const canPlace = await deepbookClient.canPlaceLimitOrder({
    poolKey: MARKET.key,
    balanceManagerKey: MANAGER_KEY,
    price,
    quantity,
    isBid: request.side === 'buy',
    payWithDeep: true,
    // This is only a current eligibility read; the transaction below retains the requested expiry.
    expireTimestamp: Date.now() + 30_000,
  });
  if (!canPlace) {
    throw new Error('BalanceManager chưa đủ tài sản hoặc DEEP để đặt lệnh.');
  }

  const transaction = new Transaction();
  transaction.setSender(owner);
  transaction.setGasBudget(Number(ORDER_GAS_BUDGET));
  transaction.add(
    deepbookClient.deepBook.placeLimitOrder({
      poolKey: MARKET.key,
      balanceManagerKey: MANAGER_KEY,
      clientOrderId,
      price,
      quantity,
      isBid: request.side === 'buy',
      expiration,
      orderType: ORDER_TYPES[request.timeInForce],
      selfMatchingOption: SelfMatchingOptions.SELF_MATCHING_ALLOWED,
      payWithDeep: true,
    }),
  );
  const bytes = await transaction.build({ client });
  const simulated = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (simulated.$kind === 'FailedTransaction') {
    throw new Error(
      request.timeInForce === 'POST_ONLY'
        ? 'Mô phỏng lệnh POST_ONLY thất bại; có thể do giá giao cắt sổ lệnh hoặc điều kiện on-chain khác.'
        : 'Mô phỏng lệnh thất bại; kiểm tra lại số dư, phí và thông số lệnh.',
    );
  }
  const gas = simulated.Transaction.effects?.gasUsed;
  if (!gas) throw new Error('Không đọc được ước tính gas của lệnh.');
  const gasEstimate =
    BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate);
  const prepared = Transaction.from(bytes);

  return {
    transaction: prepared,
    digest: await prepared.getDigest(),
    gasEstimate: gasEstimate > 0n ? gasEstimate : 0n,
    owner,
    managerId: portfolio.managerId,
    side: request.side,
    price,
    quantity,
    clientOrderId,
    timeInForce: request.timeInForce,
    expiration,
    takerFeeRate,
    makerFeeRate,
    minimumDeepStake,
  };
}

export const limitOrderScales = {
  price: 10n ** BigInt(MARKET.quote.decimals),
  feeRate: BigInt(FLOAT_SCALAR),
};
