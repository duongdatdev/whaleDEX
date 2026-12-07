'use client';

import { useState } from 'react';
import styles from './product-desk.module.css';
import screen from './outcomes-demo.module.css';
import { outcomesSchema } from '@whaledex/shared';
import { useSandbox } from '../lib/use-sandbox';

export function OutcomesDemo() {
  const { data, pending, error, request } = useSandbox('demo/outcomes', outcomesSchema);
  const markets = data?.markets ?? [];
  const [category, setCategory] = useState('Nổi bật');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('volume');
  const [id, setId] = useState('price');
  const picks = Object.fromEntries(
    (data?.tickets ?? []).map((ticket) => [ticket.marketId, ticket.side]),
  );
  const resolved = Object.fromEntries(
    (data?.tickets ?? []).map((ticket) => [ticket.marketId, ticket.status === 'settled']),
  );
  const visible = markets
    .filter(
      (item) =>
        (category === 'Nổi bật' ||
          category === item.category ||
          (category === 'Của tôi' && picks[item.id] !== undefined)) &&
        item.title.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')),
    )
    .sort((a, b) => (sort === 'volume' ? b.volume - a.volume : b.interest - a.interest));
  const market = visible.find((item) => item.id === id) ?? visible[0];
  const current = market?.id ?? '';
  const done = resolved[current];
  const pick = picks[current];
  const format = (value: number) => value.toLocaleString('vi-VN');
  return (
    <div className={screen.page}>
      <p>Sandbox: xác suất, khối lượng và kết quả đều là fixture mô phỏng.</p>
      {pending && <p role="status">Đang tải thị trường mô phỏng…</p>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => void request()}>Tải lại</button>
        </p>
      )}
      <div className={screen.filters}>
        <nav aria-label="Chủ đề thị trường">
          {['Nổi bật', ...markets.map((item) => item.category), 'Của tôi'].map((label) => (
            <button
              key={label}
              aria-pressed={category === label}
              onClick={() => setCategory(label)}
            >
              {label}
            </button>
          ))}
        </nav>
        <input
          type="search"
          aria-label="Tìm thị trường"
          placeholder="Tìm thị trường…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {!market && (
        <p role="status">
          {query
            ? 'Không tìm thấy thị trường phù hợp.'
            : 'Chưa có dự đoán. Chọn một thị trường trong mục Nổi bật.'}
        </p>
      )}
      {market && (
        <div className={screen.workspace}>
          <section className={screen.chart} aria-label="Thị trường đang xem">
            <small>{market.category} · Dữ liệu mô phỏng</small>
            <h2>{market.title}</h2>
            <div className={screen.chartOdds} aria-label="Xác suất trước quyết toán">
              <span>
                Có <strong>{market.chances.at(-1)}%</strong>
              </span>
              <span>
                Không <strong>{100 - market.chances.at(-1)!}%</strong>
              </span>
            </div>
            <svg
              viewBox="0 0 600 130"
              role="img"
              aria-label={
                'Diễn biến xác suất Có qua 7 mốc mô phỏng: ' + market.chances.join('%, ') + '%'
              }
            >
              {[25, 50, 75].map((value) => (
                <g key={value}>
                  <line x1="0" x2="550" y1={110 - value} y2={110 - value} />
                  <text x="558" y={114 - value}>
                    {value}%
                  </text>
                </g>
              ))}
              <polyline
                points={market.chances.map((value, i) => `${i * 91},${110 - value}`).join(' ')}
              />
            </svg>
            <h3>Điều kiện quyết toán</h3>
            <p>{market.rule}</p>
          </section>
          <section className={styles.detail} aria-label="Phiên dự đoán">
            <h2>Phiếu dự đoán</h2>
            <dl className={styles.metrics}>
              <div>
                <dt>{done ? 'Cuối phiên' : 'Đầu phiên'}</dt>
                <dd>
                  {done ? market.close : market.initial} <small>{market.unit}</small>
                </dd>
              </div>
              <div>
                <dt>Ngưỡng quyết toán</dt>
                <dd>{market.target}</dd>
              </div>
            </dl>
            <h3>Dự đoán của bạn</h3>
            <div className={styles.choices}>
              {[true, false].map((side) => (
                <button
                  key={String(side)}
                  disabled={done || pending}
                  aria-pressed={pick === side}
                  onClick={() => void request('/pick', { marketId: current, side })}
                >
                  {side ? 'Có' : 'Không'}
                </button>
              ))}
            </div>
            <p role="status">
              {done
                ? `Kết quả: ${market.yes ? 'Có' : 'Không'}. Bạn đã dự đoán ${pick === market.yes ? 'đúng' : 'sai'}.`
                : 'Kết thúc phiên để xem kết quả mô phỏng.'}
            </p>
            {done ? (
              <p>Đã quyết toán fixture một lần. Phiếu này đã khóa.</p>
            ) : (
              <button
                disabled={pick === undefined || pending}
                onClick={() => void request('/settle', { marketId: current })}
              >
                Kết thúc phiên demo
              </button>
            )}
            {!done && (
              <button
                disabled={pick === undefined || pending}
                onClick={() => void request('/cancel', { marketId: current })}
              >
                Hủy phiếu sandbox
              </button>
            )}
          </section>
        </div>
      )}
      <section className={screen.marketList} aria-label="Danh sách thị trường">
        <div className={screen.listHeading}>
          <h2>{category === 'Của tôi' ? 'Dự đoán của tôi' : 'Thị trường dự đoán'}</h2>
          <select
            aria-label="Sắp xếp thị trường"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="volume">Khối lượng 24h</option>
            <option value="interest">Hợp đồng mở</option>
          </select>
        </div>
        <div className={screen.cards}>
          {visible.map((item) => {
            const chance = item.chances.at(-1)!;
            return (
              <article key={item.id} className={item.id === current ? screen.selected : undefined}>
                <small>
                  {item.category} · {resolved[item.id] ? 'Đã quyết toán' : 'Đang mở'}
                </small>
                <h3>
                  <button aria-pressed={item.id === current} onClick={() => setId(item.id)}>
                    {item.title}
                  </button>
                </h3>
                <div className={screen.odds}>
                  <span>
                    Có <strong>{chance}%</strong>
                  </span>
                  <span>
                    Không <strong>{100 - chance}%</strong>
                  </span>
                </div>
                <dl>
                  <div>
                    <dt>Khối lượng 24h</dt>
                    <dd>{format(item.volume)} DBUSDC</dd>
                  </div>
                  <div>
                    <dt>Hợp đồng mở</dt>
                    <dd>{format(item.interest)} DBUSDC</dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
