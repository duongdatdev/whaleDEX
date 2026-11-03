'use client';

import { useEffect, useState } from 'react';
import { advanceDemoMarket, demoBook, demoTickMs, startDemoMarket } from '../lib/demo-spot-market';
import { SpotCandlestickChart } from './spot-candlestick-chart';
import { SpotFundingHint, type FundingShortfall } from './spot-funding-hint';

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
  const [market, setMarket] = useState(startDemoMarket);
  const [paused, setPaused] = useState(false);
  const [shortfall, setShortfall] = useState<FundingShortfall | ''>('');
  const [preview, setPreview] = useState<{
    side: string;
    type: string;
    quantity: string;
    price: string;
  }>();

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setMarket(advanceDemoMarket), demoTickMs);
    return () => window.clearInterval(timer);
  }, [paused]);

  const last = market.trades[0]!;
  const asks = demoBook(market, 'sell');
  const bids = demoBook(market, 'buy');
  const priceClass = last.side === 'buy' ? 'spot-bid' : 'spot-ask';

  return (
    <div className="spot-demo">
      <section className="panel demo-book" aria-labelledby="demo-book-title">
        <div className="spot-panel-header">
          <h2 id="demo-book-title">Sổ lệnh</h2>
          <span>Demo</span>
        </div>
        <table className="spot-trades demo-orderbook" aria-label="Sổ lệnh giả lập">
          <thead>
            <tr>
              <th scope="col">Giá (DBUSDC)</th>
              <th scope="col">SL (SUI)</th>
            </tr>
          </thead>
          <tbody aria-label="Lệnh bán mẫu">
            {asks
              .slice()
              .reverse()
              .map((level, index) => (
                <tr key={index} className="demo-ask-level">
                  <td className="spot-ask">{demoPrice.format(level.price)}</td>
                  <td>{demoSize.format(level.size)}</td>
                </tr>
              ))}
          </tbody>
          <tbody>
            <tr>
              <td colSpan={2} className="demo-book-last">
                <strong className={priceClass}>{demoPrice.format(last.price)}</strong>
                <span>Giá khớp mẫu</span>
              </td>
            </tr>
          </tbody>
          <tbody aria-label="Lệnh mua mẫu">
            {bids.map((level, index) => (
              <tr key={index} className="demo-bid-level">
                <td className="spot-bid">{demoPrice.format(level.price)}</td>
                <td>{demoSize.format(level.size)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
        </div>
        <SpotCandlestickChart candles={market.candles} lastTradeId={last.id} demo />
      </section>
      <section className="spot-history demo-ticket" aria-labelledby="demo-order-title">
        <h2 id="demo-order-title">Thử đặt lệnh Spot</h2>
        <label className="demo-scenario">
          Tình huống Demo
          <select
            value={shortfall}
            onChange={(e) => {
              setShortfall(e.target.value as FundingShortfall | '');
              setPreview(undefined);
            }}
          >
            <option value="">Đủ số dư</option>
            <option value="input">Thiếu token đặt lệnh</option>
            <option value="fee">Thiếu DEEP trả phí</option>
            <option value="gas">Thiếu SUI trả gas</option>
          </select>
        </label>
        {shortfall && (
          <SpotFundingHint kind={shortfall} token="DBUSDC" canDeposit={shortfall === 'input'} />
        )}
        <form
          className="trade-form"
          onChange={() => setPreview(undefined)}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setPreview({
              side: String(data.get('side')),
              type: String(data.get('type')),
              quantity: String(data.get('quantity')),
              price: String(data.get('price')),
            });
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
            <input name="quantity" type="number" min="0.000000001" step="any" required />
          </label>
          <label>
            Giá tham chiếu (DBUSDC)
            <input
              name="price"
              type="number"
              min="0.000001"
              step="any"
              defaultValue="1.55"
              required
            />
          </label>
          <button disabled={!!shortfall}>Xem lại lệnh mẫu</button>
        </form>
        {preview && (
          <p role="status">
            Demo · {preview.side} {preview.quantity} SUI · {preview.type} · {preview.price}{' '}
            DBUSDC/SUI. Bản xem lại chỉ dùng để thử giao diện.
          </p>
        )}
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
  );
}
