'use client';

import { useEffect, useState } from 'react';
import { formatUnits, parseUnits } from '../lib/amounts';
import { demoBook, demoTickMs } from '../lib/demo-spot-market';
import {
  cancelDemoOrder,
  demoAvailable,
  demoOrderError,
  placeDemoOrder,
  stepDemoTrading,
  type DemoOrderInput,
} from '../lib/demo-spot-orders';
import { useDemoWallet } from './demo-wallet';
import { SpotCandlestickChart } from './spot-candlestick-chart';
import { SpotOrderBook } from './spot-order-book';
import { SpotActivity } from './spot-activity';

const demoTime = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const demoPrice = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});
const demoSize = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function DemoMarketChart() {
  const [trading, setTrading] = useDemoWallet();
  const { market, orders } = trading;
  const available = demoAvailable(trading);
  const [paused, setPaused] = useState(false);
  const [shortfall, setShortfall] = useState('');
  const [preview, setPreview] = useState<DemoOrderInput>();
  const [error, setError] = useState('');
  const [cancelId, setCancelId] = useState<number>();

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setTrading(stepDemoTrading), demoTickMs);
    return () => window.clearInterval(timer);
  }, [paused, setTrading]);

  const last = market.trades[0]!;
  const asks = demoBook(market, 'sell');
  const bids = demoBook(market, 'buy');
  const priceClass = last.side === 'buy' ? 'spot-bid' : 'spot-ask';
  const openOrders = orders.filter(({ status }) => status === 'open');
  const recentOrders = orders.slice(-30).reverse();
  const describe = (order: DemoOrderInput) =>
    `${order.side === 'buy' ? 'Mua' : 'Bán'} ${formatUnits(order.quantity, 1)} SUI · ${order.type} · ${formatUnits(order.limit, 4)} DBUSDC/SUI`;

  return (
    <>
      <div className="spot-demo">
        <section className="panel demo-book" aria-labelledby="demo-book-title">
          <div className="spot-panel-header">
            <h2 id="demo-book-title">Sổ lệnh</h2>
            <span>Demo</span>
          </div>
          <SpotOrderBook
            demo
            bids={bids}
            asks={asks}
            last={
              <div className="demo-book-last">
                <strong className={priceClass}>{demoPrice.format(last.price)}</strong> · Giá khớp
                mẫu
              </div>
            }
          />
        </section>
        <section className="panel terminal-chart-panel" aria-labelledby="demo-chart-title">
          <div className="spot-panel-header">
            <h2 id="demo-chart-title">Biểu đồ SUI / DBUSDC</h2>
            <strong className="demo-badge">DEMO · Dữ liệu giả lập</strong>
          </div>
          <div className="spot-chart-toolbar demo-chart-toolbar">
            <span>Nến 1 phút · Đồng hồ mô phỏng UTC+7</span>
            <button type="button" onClick={() => setPaused((previous) => !previous)}>
              {paused ? 'Tiếp tục mô phỏng' : 'Tạm dừng mô phỏng'}
            </button>
            {paused && (
              <button type="button" onClick={() => setTrading(stepDemoTrading)}>
                Tiến một nhịp
              </button>
            )}
          </div>
          <SpotCandlestickChart candles={market.candles} lastTradeId={last.id} demo />
        </section>
        <section className="spot-history demo-ticket" aria-labelledby="demo-order-title">
          <h2 id="demo-order-title">Thử đặt lệnh Spot</h2>
          <p>
            Khả dụng: {formatUnits(available.SUI, 9)} SUI · {formatUnits(available.DBUSDC, 6)}{' '}
            DBUSDC
          </p>
          <p>Lô 0,1 SUI · Bước giá 0,0001 DBUSDC · Khớp ở nhịp sau, không tính phí.</p>
          <label className="demo-scenario">
            Tình huống Demo
            <select
              value={shortfall}
              onChange={(e) => {
                setShortfall(e.target.value);
                setPreview(undefined);
                setError('');
              }}
            >
              <option value="">Đủ số dư</option>
              <option value="input">Thiếu token đặt lệnh</option>
              <option value="fee">Thiếu DEEP trả phí</option>
              <option value="gas">Thiếu SUI trả gas</option>
            </select>
          </label>
          {shortfall && (
            <p role="status">
              {shortfall === 'fee'
                ? 'Thiếu DEEP trả phí'
                : shortfall === 'gas'
                  ? 'Thiếu SUI trả gas'
                  : 'Thiếu token đặt lệnh'}
              . Chọn “Đủ số dư” để tiếp tục mô phỏng.
            </p>
          )}
          <form
            className="trade-form"
            onChange={() => {
              setPreview(undefined);
              setError('');
            }}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              try {
                const input = {
                  side: data.get('side') === 'Bán' ? 'sell' : 'buy',
                  type: data.get('type') as DemoOrderInput['type'],
                  quantity: parseUnits(String(data.get('quantity')).trim(), 1),
                  limit: parseUnits(String(data.get('price')).trim(), 4),
                } satisfies DemoOrderInput;
                const problem = demoOrderError(trading, input);
                if (problem) throw new Error(problem);
                setPreview(input);
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Không thể xem lại lệnh.');
              }
            }}
          >
            <label>
              Chiều lệnh
              <select name="side">
                <option>Mua</option>
                <option>Bán</option>
              </select>
            </label>
            <label>
              Loại lệnh
              <select name="type">
                <option>Limit</option>
                <option>Market</option>
                <option>Post-only</option>
              </select>
            </label>
            <label>
              Số lượng (SUI)
              <input name="quantity" inputMode="decimal" required />
            </label>
            <label>
              Giá giới hạn hoặc bảo vệ (DBUSDC)
              <input name="price" inputMode="decimal" defaultValue="1.55" required />
            </label>
            <button disabled={!!shortfall}>Xem lại lệnh mẫu</button>
          </form>
          {error && <p role="alert">{error}</p>}
          {preview && (
            <div>
              <p role="status">Xem lại lệnh demo · {describe(preview)}</p>
              <button
                type="button"
                onClick={() => {
                  const problem = demoOrderError(trading, preview);
                  if (problem) {
                    setError(problem);
                    return;
                  }
                  setTrading((state) => placeDemoOrder(state, preview));
                  setPreview(undefined);
                }}
              >
                Xác nhận đặt lệnh demo
              </button>
            </div>
          )}
          {orders.length > 0 && <p role="status">Lệnh demo gần nhất: #{orders.at(-1)!.id}</p>}
        </section>

        <aside className="terminal-market-rail demo-rail" aria-label="Thị trường giả lập">
          <section className="panel">
            <h2>Thị trường Demo</h2>
            <div className="spot-market-row">
              <strong>SUI / DBUSDC</strong>
              <span className={priceClass}>{demoPrice.format(last.price)}</span>
            </div>
            <dl className="ticket-summary">
              <div>
                <dt>Mua tốt nhất</dt>
                <dd className="spot-bid">{demoPrice.format(bids[0]!.price)}</dd>
              </div>
              <div>
                <dt>Bán tốt nhất</dt>
                <dd className="spot-ask">{demoPrice.format(asks[0]!.price)}</dd>
              </div>
            </dl>
          </section>
          <section className="panel">
            <div className="spot-panel-header">
              <h2>Khớp gần đây</h2>
              <span>Demo</span>
            </div>
            <table className="spot-trades" aria-label="Lượt khớp giả lập">
              <thead>
                <tr>
                  <th scope="col">Giá (DBUSDC)</th>
                  <th scope="col">SL (SUI)</th>
                  <th scope="col">Giờ</th>
                </tr>
              </thead>
              <tbody>
                {market.trades.map((trade) => (
                  <tr key={trade.id} className="spot-new-fill">
                    <td className={trade.side === 'buy' ? 'spot-bid' : 'spot-ask'}>
                      {demoPrice.format(trade.price)}
                    </td>
                    <td>{demoSize.format(trade.size)}</td>
                    <td>
                      <time dateTime={new Date(trade.time).toISOString()}>
                        {demoTime.format(trade.time)}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </aside>
      </div>
      <SpotActivity
        demo
        demoHistory={{
          orders: recentOrders.length ? (
            <ul>
              {recentOrders.map((order) => (
                <li key={order.id}>
                  #{order.id} · {describe(order)} ·{' '}
                  {order.status === 'filled'
                    ? 'Đã khớp'
                    : order.status === 'cancelled'
                      ? 'Đã hủy phần còn lại'
                      : 'Đang mở'}{' '}
                  · Khớp {formatUnits(order.quantity - order.remaining, 1)} SUI
                </li>
              ))}
            </ul>
          ) : (
            <p>Chưa đặt lệnh mô phỏng.</p>
          ),
          fills: recentOrders.some(({ fills }) => fills.length) ? (
            <ul>
              {recentOrders.flatMap((order) =>
                order.fills.map((fill, index) => (
                  <li key={`${order.id}-${index}`}>
                    #{order.id} · {formatUnits(fill.quantity, 1)} SUI tại{' '}
                    {formatUnits(fill.price, 4)} DBUSDC/SUI · Nhịp {fill.tick}
                  </li>
                )),
              )}
            </ul>
          ) : (
            <p>Chưa có lượt khớp mô phỏng.</p>
          ),
        }}
      >
        {openOrders.length ? (
          <ul>
            {openOrders.map((order) => (
              <li key={order.id}>
                #{order.id} · {describe(order)} · Còn {formatUnits(order.remaining, 1)} SUI{' '}
                {cancelId === order.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setTrading((state) => cancelDemoOrder(state, order.id));
                        setCancelId(undefined);
                      }}
                    >
                      Xác nhận hủy #{order.id}
                    </button>{' '}
                    <button type="button" onClick={() => setCancelId(undefined)}>
                      Giữ lệnh #{order.id}
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setCancelId(order.id)}>
                    Hủy #{order.id}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>Chưa có lệnh đang mở.</p>
        )}
      </SpotActivity>
    </>
  );
}
