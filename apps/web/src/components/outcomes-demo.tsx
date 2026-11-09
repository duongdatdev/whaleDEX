'use client';

import { useState } from 'react';
import styles from './product-desk.module.css';
import screen from './outcomes-demo.module.css';

const markets = [
  {
    id: 'price',
    chances: [38, 44, 41, 50, 48, 57, 61],
    volume: 18240,
    interest: 7650,
    category: 'Crypto',
    title: 'SUI đóng cửa trên 3 DBUSDC?',
    unit: 'DBUSDC',
    initial: '2,85',
    close: '3,12',
    target: '3,00',
    yes: true,
    rule: 'Giá đóng cửa phải lớn hơn 3 DBUSDC.',
  },
  {
    id: 'volume',
    chances: [57, 60, 54, 49, 51, 46, 42],
    volume: 9600,
    interest: 8200,
    category: 'DeFi',
    title: 'Khối lượng Spot đạt 50.000 SUI?',
    unit: 'SUI',
    initial: '36.400',
    close: '48.600',
    target: '50.000',
    yes: false,
    rule: 'Tổng lượng SUI khớp trong phiên phải đạt ít nhất 50.000 SUI.',
  },
  {
    id: 'validators',
    chances: [55, 56, 62, 60, 65, 69, 72],
    volume: 4320,
    interest: 2800,
    category: 'Mạng Sui',
    title: 'Có ít nhất 12 validator hoạt động?',
    unit: 'validator',
    initial: '10',
    close: '12',
    target: '12',
    yes: true,
    rule: 'Đếm các validator hoạt động lúc kết thúc phiên.',
  },
];

export function OutcomesDemo() {
  const [category, setCategory] = useState('Nổi bật');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('volume');
  const [id, setId] = useState(markets[0]!.id);
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const [resolved, setResolved] = useState<Record<string, boolean>>({});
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
                  disabled={done}
                  aria-pressed={pick === side}
                  onClick={() => setPicks({ ...picks, [current]: side })}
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
              <button
                onClick={() => {
                  setResolved({ ...resolved, [current]: false });
                  setPicks((previous) => {
                    const next = { ...previous };
                    delete next[current];
                    return next;
                  });
                }}
              >
                Thử lại
              </button>
            ) : (
              <button
                disabled={pick === undefined}
                onClick={() => setResolved({ ...resolved, [current]: true })}
              >
                Kết thúc phiên demo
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
