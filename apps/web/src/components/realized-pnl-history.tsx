'use client';

import { useMemo, useState } from 'react';
import styles from '../app/assets/portfolio.module.css';

type Point = { time: number; value: number };

export function RealizedPnlHistory({
  series,
  reasons,
  now,
}: {
  series: Point[];
  reasons: string[];
  now: number;
}) {
  const [days, setDays] = useState(7);
  const windowMs = days * 86_400_000;
  const cutoff = now - windowMs;
  const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });
  const points = useMemo(() => {
    const ordered = [...series].sort((a, b) => a.time - b.time);
    const baseline = ordered.filter(({ time }) => time < cutoff).at(-1)?.value;
    return ordered
      .filter(({ time }) => time >= cutoff && time <= now)
      .map((point) => ({ ...point, value: point.value - (baseline ?? 0) }));
  }, [cutoff, now, series]);
  const values = points.map(({ value }) => value);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const coordinates = points
    .map(
      (point) =>
        `${12 + ((point.time - cutoff) * 576) / windowMs},${145 - ((point.value - low) * 120) / span}`,
    )
    .join(' ');
  return (
    <section className={styles.positions} aria-labelledby="realized-pnl-history-title">
      <div className={styles.sectionTitle}>
        <h3 id="realized-pnl-history-title">PnL đã thực hiện theo fills</h3>
        <label>
          Khoảng thời gian{' '}
          <select
            aria-label="Khoảng thời gian PnL đã thực hiện"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={1}>24 giờ</option>
            <option value={7}>7 ngày</option>
            <option value={30}>30 ngày</option>
          </select>
        </label>
      </div>
      {points.length > 1 ? (
        <svg
          viewBox="0 0 600 160"
          role="img"
          aria-label={`PnL đã thực hiện quan sát trong ${days === 1 ? '24 giờ' : days + ' ngày'}, DBUSDC`}
        >
          <line
            x1="12"
            x2="588"
            y1={145 - ((0 - low) * 120) / span}
            y2={145 - ((0 - low) * 120) / span}
          />
          <polyline points={coordinates} />
        </svg>
      ) : (
        <p>
          {points.length === 1
            ? 'Chỉ có một fill đã thực hiện trong kỳ; chưa đủ điểm để vẽ biểu đồ.'
            : 'Chưa có fill đã thực hiện trong khoảng thời gian này.'}
        </p>
      )}
      {points.length > 0 && !series.some(({ time }) => time < cutoff) && (
        <p>Chưa có mốc trước kỳ; biểu đồ bắt đầu từ lũy kế của fill quan sát đầu tiên.</p>
      )}
      <p>
        Chỉ gồm kết quả đã thực hiện từ fills được xác minh. Lịch sử và dòng tiền có thể chưa đầy
        đủ.
      </p>
      {!!reasons.length && (
        <ul aria-label="Độ phủ biểu đồ PnL">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {points.length > 0 && (
        <table>
          <caption>Lũy kế PnL đã thực hiện trong kỳ đã chọn, sau mốc trước kỳ nếu có</caption>
          <thead>
            <tr>
              <th scope="col">Thời điểm</th>
              <th scope="col">PnL DBUSDC</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point, index) => {
              const eventTime = new Date(point.time);
              const exactTime = eventTime.toISOString();
              return (
                <tr key={`${point.time}:${index}`}>
                  <th scope="row">
                    <time dateTime={exactTime} title={exactTime}>
                      {eventTime.toLocaleString('vi-VN')}
                    </time>
                  </th>
                  <td>{number.format(point.value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
