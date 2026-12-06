import { accountOrdersSchema } from '@whaledex/shared';
import { readAccountApi } from './account-read-client';
import { deepbook } from '@mysten/deepbook-v3';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';
import { MARKET, verifyMarket } from './deepbook';
import { verifyBalanceManager } from './balance-manager';

const MANAGER_KEY = 'WHALEDEX_ACCOUNT';
const CANCEL_GAS_BUDGET = 250_000_000n;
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

export type PreparedCancelOrder = {
  transaction: Transaction;
  digest: string;
  gasEstimate: bigint;
  owner: string;
  managerId: string;
  orderId: string;
  order: OpenOrderSnapshot;
};

function normalizeOwner(owner: string) {
  if (!isValidSuiAddress(owner)) throw new Error('Địa chỉ ví Sui không hợp lệ.');
  return normalizeSuiAddress(owner);
}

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
): Promise<OpenOrderSnapshot[]> {
  const owner = normalizeOwner(ownerInput);
  if (client.network !== 'testnet') throw new Error('Testnet required');
  try {
    const manager = normalizeSuiAddress(managerIdInput);
    const data = await readAccountApi(
      owner + '/managers/' + manager + '/orders',
      accountOrdersSchema,
    );
    if (data.orders.some((order) => order.managerId !== manager))
      throw new Error('Manager mismatch');
    return data.orders.map((order) => ({
      ...order,
      clientOrderId: BigInt(order.clientOrderId),
      price: BigInt(order.price),
      quantity: BigInt(order.quantity),
      filledQuantity: BigInt(order.filledQuantity),
      remainingQuantity: BigInt(order.remainingQuantity),
      expiration: BigInt(order.expiration),
    }));
  } catch {
    /* Read-only RPC fallback when the API is unavailable. */
  }
  const [, manager] = await Promise.all([
    verifyMarket(client),
    verifyBalanceManager(client, owner, managerIdInput),
  ]);
  if (manager.owner !== owner) throw new Error('BalanceManager không thuộc ví hiện tại.');

  const managerId = normalizeSuiAddress(manager.id);
  const deepBook = client.$extend(
    deepbook({ address: owner, balanceManagers: { [MANAGER_KEY]: { address: managerId } } }),
  ).deepbook;
  const orderIds = [...new Set(await deepBook.accountOpenOrders(MARKET.key, MANAGER_KEY))];
  if (orderIds.length === 0) return [];

  const orders = await deepBook.getOrders(MARKET.key, orderIds);
  if (!orders || orders.length !== orderIds.length) {
    throw new Error('Không đọc đủ chi tiết open order từ pool SUI/DBUSDC.');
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

/** Prepare and simulate a safe cancel. It never signs, submits, or retries the transaction. */
export async function prepareCancelOrder(
  client: SuiGrpcClient,
  ownerInput: string,
  managerIdInput: string,
  orderIdInput: string,
): Promise<PreparedCancelOrder> {
  const owner = normalizeOwner(ownerInput);
  const orderId = normalizeOrderId(orderIdInput);
  const orders = await readOpenOrders(client, owner, managerIdInput);
  const order = orders.find((candidate) => candidate.orderId === orderId);
  if (!order || order.remainingQuantity === 0n) {
    throw new Error('Lệnh không còn mở; hãy làm mới open orders trước khi tiếp tục.');
  }

  const managerId = order.managerId;
  const gasBalance = await client.core.getBalance({ owner });
  if (BigInt(gasBalance.balance.balance) < CANCEL_GAS_BUDGET) {
    throw new Error('Ví cần giữ ít nhất 0,25 SUI để dự phòng gas cho thao tác hủy.');
  }
  const deepBook = client.$extend(
    deepbook({ address: owner, balanceManagers: { [MANAGER_KEY]: { address: managerId } } }),
  ).deepbook;
  const transaction = new Transaction();
  transaction.setSender(owner);
  transaction.setGasBudget(Number(CANCEL_GAS_BUDGET));
  transaction.add(deepBook.deepBook.cancelLiveOrder(MARKET.key, MANAGER_KEY, orderId));

  const bytes = await transaction.build({ client });
  const simulated = await client.core.simulateTransaction({
    transaction: bytes,
    include: { effects: true },
  });
  if (simulated.$kind === 'FailedTransaction') {
    throw new Error(
      'Mô phỏng hủy lệnh thất bại; lệnh có thể đã đổi trạng thái. Làm mới open orders, không tự gửi lại.',
    );
  }
  const gas = simulated.Transaction?.effects?.gasUsed;
  if (!gas) throw new Error('Không đọc được ước tính gas của lệnh hủy.');

  const prepared = Transaction.from(bytes);
  const gasEstimate =
    BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate);
  return {
    transaction: prepared,
    digest: await prepared.getDigest(),
    gasEstimate: gasEstimate > 0n ? gasEstimate : 0n,
    owner,
    managerId,
    orderId,
    order,
  };
}
