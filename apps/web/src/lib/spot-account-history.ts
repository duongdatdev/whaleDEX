import { z } from 'zod';

export const historyLimit = 50;
export const historyDays = 365;
export const managerId = z.string().regex(/^0x[a-f0-9]{64}$/);
const orderId = z.string().regex(/^\d+$/);
const amount = z.number().finite().nonnegative();
const time = z.number().int().positive().max(8_640_000_000_000_000);
const orders = z.array(
  z.object({
    order_id: orderId,
    balance_manager_id: managerId,
    type: z.enum(['buy', 'sell']),
    current_status: z.string(),
    price: amount,
    original_quantity: amount,
    filled_quantity: amount,
    remaining_quantity: amount,
    last_updated_at: time,
  }),
);
const trades = z.array(
  z.object({
    event_digest: z.string().min(1),
    digest: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
    timestamp: time,
    price: amount,
    base_volume: amount.positive(),
    quote_volume: amount,
    taker_is_bid: z.boolean(),
    maker_balance_manager_id: managerId,
    taker_balance_manager_id: managerId,
    maker_order_id: orderId,
    taker_order_id: orderId,
    maker_fee: z.number().finite(),
    taker_fee: z.number().finite(),
    maker_fee_is_deep: z.boolean(),
    taker_fee_is_deep: z.boolean(),
  }),
);

export function normalizeAccountHistory(
  manager: string,
  orderRows: unknown,
  makerRows: unknown,
  takerRows: unknown,
) {
  const fills = (['maker', 'taker'] as const).flatMap((role) =>
    trades
      .parse(role === 'maker' ? makerRows : takerRows)
      .filter((trade) => trade[`${role}_balance_manager_id`] === manager)
      .map((trade) => ({
        id: `${role}:${trade.event_digest}`,
        digest: trade.digest,
        time: trade.timestamp,
        order: trade[`${role}_order_id`],
        side: (role === 'taker' ? trade.taker_is_bid : !trade.taker_is_bid) ? 'Mua' : 'Bán',
        role,
        price: trade.price,
        size: trade.base_volume,
        quote: trade.quote_volume,
        fee: trade[`${role}_fee`],
        feeInDeep: trade[`${role}_fee_is_deep`],
      })),
  );
  return {
    orders: orders
      .parse(orderRows)
      .filter((order) => order.balance_manager_id === manager)
      .sort((a, b) => b.last_updated_at - a.last_updated_at),
    fills: [...new Map(fills.map((fill) => [fill.id, fill])).values()].sort(
      (a, b) => b.time - a.time,
    ),
  };
}

export type SpotAccountHistory = ReturnType<typeof normalizeAccountHistory>;

export function spotOrderStatus(order: SpotAccountHistory['orders'][number]) {
  switch (order.current_status.toLowerCase()) {
    case 'filled':
      return 'Đã khớp';
    case 'canceled':
    case 'cancelled':
      return order.filled_quantity > 0 ? 'Đã hủy phần còn lại' : 'Đã hủy';
    case 'expired':
      return 'Đã hết hạn';
    case 'placed':
    case 'open':
      return order.filled_quantity > 0 ? 'Khớp một phần' : 'Đang chờ';
    case 'partiallyfilled':
    case 'partially_filled':
      return 'Khớp một phần';
    default:
      return order.current_status;
  }
}
