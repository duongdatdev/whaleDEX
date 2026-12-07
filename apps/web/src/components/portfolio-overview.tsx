'use client';

import { useState } from 'react';
import Link from 'next/link';
import { SpotActivity } from './spot-activity';
import { useDemoWallet } from './demo-wallet';
import { formatUnits } from '../lib/amounts';
import { demoAvailable } from '../lib/demo-spot-orders';
import styles from '../app/assets/portfolio.module.css';

const values = [
  1000, 1012, 1006, 997, 1018, 1027, 1021, 1038, 1031, 1023, 1043, 1049, 1042, 1065, 1057, 1051,
  1069, 1080, 1072, 1091, 1084, 1099, 1091, 1081, 1104, 1116, 1108, 1128, 1122, 1140,
];
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const seriesNames = ['Giá trị tài khoản', 'Lãi/lỗ'] as const;
const decimals = { SUI: 9, DBUSDC: 6 };

export function PortfolioOverview({ demo }: { demo: boolean }) {
  const [days, setDays] = useState(30);
  const [series, setSeries] = useState<(typeof seriesNames)[number]>(seriesNames[0]);
  const [activity, setActivity] = useState(false);
  const [wallet] = useDemoWallet();
  const available = demoAvailable(wallet);
  const orders = wallet.orders.slice(-30).reverse();
  const sample = values.slice(-days);
  const first = sample[0]!;
  const last = sample.at(-1)!;
  const profit = last - first;
  let peak = first,
    drawdown = 0;
  for (const value of sample) {
    peak = Math.max(peak, value);
    drawdown = Math.max(drawdown, ((peak - value) / peak) * 100);
  }
  const points = sample.map((v) => (series === seriesNames[0] ? v : v - first));
  const low = Math.min(...points),
    high = Math.max(...points);
  const coordinates = points
    .map(
      (v, i) =>
        `${12 + (i * 536) / (points.length - 1)},${146 - ((v - low) * 120) / (high - low || 1)}`,
    )
    .join(' ');
  const metrics = [
    ['Tổng giá trị', number.format(last) + ' DBUSDC'],
    ['Lãi/lỗ trong kỳ', '+' + number.format(profit) + ' DBUSDC'],
    ['Tỷ suất trong kỳ', '+' + number.format((profit / first) * 100) + '%'],
    ['Sụt giảm tối đa', number.format(drawdown) + '%'],
  ];
  return (
    <>
      <section className={styles.overview} aria-label="Tổng quan danh mục">
        <div className={styles.highlights}>
          <div>
            <h2>{demo ? 'Giá trị cuối kỳ mẫu' : 'Tổng giá trị'}</h2>
            <strong>{demo ? metrics[0]?.[1] : '—'}</strong>
          </div>
          <div>
            <h2>{demo ? 'Tỷ suất kỳ mẫu' : 'Tỷ suất trong kỳ'}</h2>
            <strong>{demo ? metrics[2]?.[1] : '—'}</strong>
          </div>
        </div>
        <div className={styles.summary}>
          <div className={styles.panelTitle}>
            <h2>Hiệu suất Spot</h2>
            <small>{demo ? days + ' ngày · Demo' : 'Sui Testnet'}</small>
          </div>
          <dl>
            {[metrics[1]!, metrics[3]!].map(([label, val]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{demo ? val : '—'}</dd>
              </div>
            ))}
          </dl>
          <p>
            {demo
              ? 'Biểu đồ dùng kỳ mẫu 7 hoặc 30 ngày. Số dư và giao dịch của phiên này nằm bên dưới.'
              : 'Số dư theo token nằm bên dưới. Chưa có chuỗi định giá danh mục Testnet.'}
          </p>
        </div>
        <div className={styles.chart}>
          <div className={styles.panelTitle}>
            <h2>{series}</h2>
            {demo && (
              <select
                aria-label="Khoảng thời gian"
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
              >
                <option value={7}>7 ngày</option>
                <option value={30}>30 ngày</option>
              </select>
            )}
          </div>
          {demo ? (
            <>
              <div role="group" aria-label="Chỉ số biểu đồ" className={styles.switches}>
                {seriesNames.map((name) => (
                  <button key={name} aria-pressed={name === series} onClick={() => setSeries(name)}>
                    {name}
                  </button>
                ))}
              </div>
              <svg
                viewBox="0 0 620 170"
                role="img"
                aria-label={`${series}, ${days} ngày, từ ${number.format(points[0]!)} đến ${number.format(points.at(-1)!)} DBUSDC`}
              >
                {[0, 0.5, 1].map((t) => (
                  <g key={t}>
                    <line x1="12" x2="548" y1={146 - 120 * t} y2={146 - 120 * t} />
                    <text x="556" y={150 - 120 * t}>
                      {number.format(low + (high - low) * t)}
                    </text>
                  </g>
                ))}
                <polyline points={coordinates} />
              </svg>
              <div className={styles.axis}>
                <span>Đầu kỳ</span>
                <span>Cuối kỳ · DBUSDC</span>
              </div>
            </>
          ) : (
            <div className={styles.empty}>
              <p>Chưa có dữ liệu hiệu suất Testnet.</p>
              <Link href="/assets?mode=demo">Xem biểu đồ demo</Link>
            </div>
          )}
        </div>
      </section>
      {demo && (
        <section className={styles.positions} aria-label="Chi tiết danh mục demo">
          <div role="group" aria-label="Chi tiết danh mục" className={styles.switches}>
            {['Số dư', 'Hoạt động'].map((label, i) => (
              <button
                key={label}
                aria-pressed={activity === Boolean(i)}
                onClick={() => setActivity(Boolean(i))}
              >
                {label}
              </button>
            ))}
          </div>
          {activity ? (
            <>
              <SpotActivity
                demo
                demoHistory={{
                  orders: orders.length ? (
                    <ul>
                      {orders.map((order) => (
                        <li key={order.id}>
                          #{order.id} · {order.side === 'buy' ? 'Mua' : 'Bán'}{' '}
                          {formatUnits(order.quantity, 1)} SUI · Khớp{' '}
                          {formatUnits(order.quantity - order.remaining, 1)} SUI ·{' '}
                          {order.status === 'filled'
                            ? 'Đã khớp'
                            : order.status === 'cancelled'
                              ? 'Đã hủy'
                              : 'Đang mở'}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>Chưa có lệnh Spot trong phiên.</p>
                  ),
                  fills: orders.some(({ fills }) => fills.length) ? (
                    <ul>
                      {orders.flatMap((order) =>
                        order.fills.map((fill, index) => (
                          <li key={`${order.id}-${index}`}>
                            #{order.id} · {formatUnits(fill.quantity, 1)} SUI tại{' '}
                            {formatUnits(fill.price, 4)} DBUSDC/SUI
                          </li>
                        )),
                      )}
                    </ul>
                  ) : (
                    <p>Chưa có lượt khớp Spot trong phiên.</p>
                  ),
                }}
              >
                <p>
                  {orders.filter(({ status }) => status === 'open').length} lệnh mở ·{' '}
                  <Link href="/trade?mode=demo#open-orders">Quản lý lệnh demo</Link>
                </p>
              </SpotActivity>
              <h2>Lịch sử Swap demo</h2>
              {wallet.swaps.length ? (
                <ol reversed>
                  {wallet.swaps
                    .slice()
                    .reverse()
                    .map((swap) => (
                      <li key={swap.id}>
                        Đổi {formatUnits(swap.amount, decimals[swap.from])} {swap.from} sang{' '}
                        {formatUnits(swap.received, decimals[swap.to])} {swap.to}
                      </li>
                    ))}
                </ol>
              ) : (
                <p>Chưa có giao dịch Swap trong phiên.</p>
              )}
            </>
          ) : (
            <table>
              <caption>Số dư phiên Trade và Swap demo</caption>
              <thead>
                <tr>
                  <th>Tài sản</th>
                  <th>Khả dụng</th>
                  <th>Đang giữ cho lệnh</th>
                </tr>
              </thead>
              <tbody>
                {(['SUI', 'DBUSDC'] as const).map((coin) => (
                  <tr key={coin}>
                    <th scope="row">{coin}</th>
                    <td>{formatUnits(available[coin], decimals[coin])}</td>
                    <td>{formatUnits(wallet.balances[coin] - available[coin], decimals[coin])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p>Phiên Trade và Swap bắt đầu lại khi tải lại trang.</p>
        </section>
      )}
    </>
  );
}
