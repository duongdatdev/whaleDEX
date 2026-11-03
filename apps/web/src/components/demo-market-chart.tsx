'use client';
import { SpotFundingHint, type FundingShortfall } from './spot-funding-hint';
import { useState } from 'react';
const closes = [
  1.12, 1.15, 1.13, 1.18, 1.16, 1.21, 1.19, 1.17, 1.24, 1.26, 1.22, 1.28, 1.25, 1.31, 1.29, 1.27,
  1.33, 1.3, 1.35, 1.32, 1.28, 1.34, 1.39, 1.36, 1.4, 1.37, 1.43, 1.41, 1.38, 1.45, 1.42, 1.48,
  1.44, 1.47, 1.43, 1.5, 1.46, 1.52, 1.49, 1.55,
];

const tape = [
  { time: '14:36:08', price: '1.5500', size: '42.80', side: 'buy' },
  { time: '14:35:52', price: '1.4900', size: '18.25', side: 'sell' },
  { time: '14:35:31', price: '1.5200', size: '63.10', side: 'buy' },
] as const;

const width = 720;
const height = 280;
const left = 52;
const right = 12;
const top = 14;
const chartHeight = 208;
const volumeHeight = 34;
const min = Math.min(...closes) - 0.04;
const max = Math.max(...closes) + 0.04;
const slot = (width - left - right) / closes.length;
const y = (price: number) => top + ((max - price) / (max - min)) * chartHeight;

export function DemoMarketChart() {
  const [shortfall, setShortfall] = useState<FundingShortfall | ''>('');
  const [range, setRange] = useState('40');
  const [preview, setPreview] = useState<{
    side: string;
    type: string;
    quantity: string;
    price: string;
  }>();
  return (
    <div className="spot-demo">
      <section className="spot-history demo-book" aria-labelledby="demo-book-title">
        <h2 id="demo-book-title">Sổ lệnh mẫu</h2>
        <table>
          <thead>
            <tr>
              <th>Chiều</th>
              <th>Giá (DBUSDC)</th>
              <th>Số lượng (SUI)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Bán</td>
              <td>1.5600</td>
              <td>32.50</td>
            </tr>
            <tr>
              <td>Bán</td>
              <td>1.5550</td>
              <td>51.75</td>
            </tr>
            <tr>
              <td>Mua</td>
              <td>1.5450</td>
              <td>47.30</td>
            </tr>
            <tr>
              <td>Mua</td>
              <td>1.5400</td>
              <td>75.00</td>
            </tr>
          </tbody>
        </table>
        <h3>Tài sản mẫu</h3>
        <p>100 SUI · 500 DBUSDC · 10 DEEP</p>
      </section>
      <section className="panel terminal-chart-panel" aria-labelledby="demo-chart-title">
        <div className="terminal-panel-heading">
          <div>
            <h2 id="demo-chart-title">Biểu đồ giá</h2>
            <p>Nến 1 ngày · minh họa giao diện</p>
          </div>
          <span className="demo-badge">DEMO · dữ liệu giả lập</span>
        </div>
        <label>
          Khoảng hiển thị{' '}
          <select value={range} onChange={(event) => setRange(event.target.value)}>
            <option value="40">40 ngày</option>
            <option value="20">20 ngày</option>
            <option value="10">10 ngày</option>
          </select>
        </label>
        <figure className="demo-chart">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Biểu đồ nến dùng dữ liệu giả lập để minh họa giao diện; không phải giá hoặc lịch sử on-chain."
          >
            {[0, 1, 2, 3].map((line) => {
              const yPos = top + (chartHeight / 3) * line;
              const price = max - ((max - min) / 3) * line;
              return (
                <g key={line}>
                  <line
                    className="demo-grid-line"
                    x1={left}
                    x2={width - right}
                    y1={yPos}
                    y2={yPos}
                  />
                  <text className="demo-axis-label" x={left - 7} y={yPos + 4} textAnchor="end">
                    {price.toFixed(3)}
                  </text>
                </g>
              );
            })}
            {closes.map((close, index) => {
              const first = closes.length - Number(range);
              if (index < first) return null;
              const previous = closes[index - 1] ?? close - 0.02;
              const open = previous + (index % 3 === 0 ? 0.012 : index % 3 === 1 ? -0.008 : 0.004);
              const high = Math.max(open, close) + 0.014 + (index % 4) * 0.003;
              const low = Math.min(open, close) - 0.013 - (index % 3) * 0.003;
              const rising = close >= open;
              const x = left + ((index - first + 0.5) * slot * closes.length) / Number(range);
              const bodyTop = Math.min(y(open), y(close));
              const bodyHeight = Math.max(2, Math.abs(y(open) - y(close)));
              const volume = 8 + ((index * 17) % 25);
              return (
                <g key={index} className={rising ? 'demo-candle-up' : 'demo-candle-down'}>
                  <line x1={x} x2={x} y1={y(high)} y2={y(low)} />
                  <rect x={x - 3.2} y={bodyTop} width="6.4" height={bodyHeight} />
                  <rect
                    className="demo-volume-bar"
                    x={x - 3.2}
                    y={height - volume}
                    width="6.4"
                    height={volume - 2}
                  />
                </g>
              );
            })}
            <line
              className="demo-volume-line"
              x1={left}
              x2={width - right}
              y1={height - volumeHeight}
              y2={height - volumeHeight}
            />
            <text className="demo-axis-label" x={left} y={height - 2}>
              Dữ liệu minh họa
            </text>
            <text className="demo-axis-label" x={width - right} y={height - 2} textAnchor="end">
              Không phải giá thật
            </text>
          </svg>
        </figure>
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
      <aside className="terminal-market-rail demo-rail" aria-label="Thị trường mẫu">
        <section className="panel">
          <h2>Thị trường mẫu</h2>
          <div className="spot-market-row">
            <strong>SUI / DBUSDC</strong>
            <span>Demo</span>
          </div>
        </section>
        <section className="panel">
          {' '}
          <div className="demo-tape">
            <div className="terminal-panel-heading">
              <h3>Khớp gần đây</h3>
              <span className="demo-badge">DEMO</span>
            </div>
            <div className="demo-tape-head" aria-hidden="true">
              <span>Giá (DBUSDC)</span>
              <span>Số lượng (SUI)</span>
              <span>Giờ</span>
            </div>
            {tape.map((trade) => (
              <div className="demo-tape-row" key={trade.time}>
                <span className={`demo-tape-price ${trade.side}`}>{trade.price}</span>
                <span>{trade.size}</span>
                <time>{trade.time}</time>
              </div>
            ))}
            <p>Toàn bộ bảng này là dữ liệu giả lập, không phản ánh lệnh trên DeepBook.</p>
          </div>
        </section>
      </aside>
    </div>
  );
}
