import { advanceDemoMarket, demoBook, startDemoMarket } from './demo-spot-market';
import { checkPriceAlerts, type PriceAlert } from './price-alerts';

export type DemoOrderInput = {
  side: 'buy' | 'sell';
  type: 'Market' | 'Limit' | 'Post-only';
  quantity: bigint;
  limit: bigint;
};

type Fill = { quantity: bigint; price: bigint; tick: number };
export type DemoOrder = DemoOrderInput & {
  id: number;
  fills: Fill[];
  remaining: bigint;
  status: 'open' | 'filled' | 'cancelled';
};

export function startDemoTrading() {
  return {
    market: startDemoMarket(),
    paused: false,
    alerts: [] as PriceAlert[],
    balances: { SUI: 100_000_000_000n, DBUSDC: 250_000_000n },
    swaps: [] as {
      id: number;
      from: 'SUI' | 'DBUSDC';
      to: 'SUI' | 'DBUSDC';
      amount: bigint;
      received: bigint;
    }[],
    orders: [] as DemoOrder[],
    nextOrderId: 1,
  };
}

export type DemoTrading = ReturnType<typeof startDemoTrading>;

// A lot is 0.1 SUI and a price tick is 0.0001 DBUSDC/SUI.
// Convert each lot and lot-price product to the wallet's raw token precision.
const rawBaseLot = 100_000_000n;
const rawQuoteLotTick = 10n;
export function demoAvailable({ balances, orders }: DemoTrading) {
  const available = { ...balances };
  for (const order of orders) {
    if (order.status !== 'open') continue;
    if (order.side === 'buy') available.DBUSDC -= order.remaining * order.limit * rawQuoteLotTick;
    else available.SUI -= order.remaining * rawBaseLot;
  }
  return available;
}

function crosses(order: DemoOrderInput, price: bigint) {
  return order.side === 'buy' ? price <= order.limit : price >= order.limit;
}

export function demoOrderError(state: DemoTrading, order: DemoOrderInput) {
  if (order.quantity <= 0n || order.limit <= 0n) return 'Nhập số lượng và giá hợp lệ.';
  const available = demoAvailable(state);
  if (
    order.side === 'buy'
      ? order.quantity * order.limit * rawQuoteLotTick > available.DBUSDC
      : order.quantity * rawBaseLot > available.SUI
  )
    return 'Số dư khả dụng trong mô phỏng không đủ.';
  if (state.orders.filter(({ status }) => status === 'open').length >= 20)
    return 'Hủy hoặc chờ khớp một lệnh mở trước khi đặt thêm.';
  const best = demoBook(state.market, order.side === 'buy' ? 'sell' : 'buy')[0]!;
  if (order.type === 'Post-only' && crosses(order, BigInt(Math.round(best.price * 10000))))
    return 'Lệnh Post-only sẽ khớp ngay ở giá hiện tại. Hãy đổi giá đặt.';
  return '';
}

export function placeDemoOrder(state: DemoTrading, input: DemoOrderInput): DemoTrading {
  if (demoOrderError(state, input)) return state;
  const order: DemoOrder = {
    ...input,
    id: state.nextOrderId,
    status: 'open',
    remaining: input.quantity,
    fills: [],
  };
  return { ...state, nextOrderId: order.id + 1, orders: [...state.orders, order] };
}

export function cancelDemoOrder(state: DemoTrading, id: number): DemoTrading {
  return {
    ...state,
    orders: state.orders.map((order) =>
      order.id === id && order.status === 'open' ? { ...order, status: 'cancelled' } : order,
    ),
  };
}

export function stepDemoTrading(state: DemoTrading): DemoTrading {
  const market = advanceDemoMarket(state.market);
  const alerts = checkPriceAlerts(state.alerts, market.trades.slice(0, 1));
  if (!state.orders.some(({ status }) => status === 'open')) return { ...state, market, alerts };
  const balances = { ...state.balances };
  const levels = {
    buy: demoBook(market, 'sell').map(toRawLevel),
    sell: demoBook(market, 'buy').map(toRawLevel),
  };
  const orders = state.orders.map((order): DemoOrder => {
    if (order.status !== 'open') return order;
    const fills = [...order.fills];
    let remaining = order.remaining;
    for (const level of levels[order.side]) {
      if (remaining === 0n || !crosses(order, level.price)) break;
      const quantity = remaining < level.quantity ? remaining : level.quantity;
      if (quantity === 0n) continue;
      fills.push({ quantity, price: level.price, tick: market.tick });
      remaining -= quantity;
      level.quantity -= quantity;
      const direction = order.side === 'buy' ? 1n : -1n;
      balances.SUI += quantity * rawBaseLot * direction;
      balances.DBUSDC -= quantity * level.price * rawQuoteLotTick * direction;
    }
    const status = remaining === 0n ? 'filled' : order.type === 'Market' ? 'cancelled' : 'open';
    return { ...order, remaining, fills, status };
  });
  return { ...state, market, alerts, balances, orders };
}

function toRawLevel(level: { price: number; size: number }) {
  return {
    price: BigInt(Math.round(level.price * 10000)),
    quantity: BigInt(Math.round(level.size * 10)),
  };
}
