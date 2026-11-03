'use client';

import { useState } from 'react';
import styles from './product-desk.module.css';

const markets = [
  {
    id: 'price',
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
  const [id, setId] = useState(markets[0]!.id);
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const [resolved, setResolved] = useState<Record<string, boolean>>({});
  const market = markets.find((item) => item.id === id)!;
  const done = resolved[id];
  const pick = picks[id];
  return (
    <div className={styles.desk}>
      <nav className={styles.directory} aria-label="Thị trường dự đoán">
        {markets.map((item) => (
          <button key={item.id} aria-pressed={item.id === id} onClick={() => setId(item.id)}>
            <small>
              {item.category} · {resolved[item.id] ? 'Đã quyết toán' : 'Đang mở'}
            </small>
            <strong>{item.title}</strong>
          </button>
        ))}
      </nav>
      <section className={styles.detail} aria-label="Phiên dự đoán">
        <h2>{market.title}</h2>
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
        <h3>Điều kiện quyết toán</h3>
        <p>{market.rule}</p>
        <h3>Dự đoán của bạn</h3>
        <div className={styles.choices}>
          {[true, false].map((side) => (
            <button
              key={String(side)}
              disabled={done}
              aria-pressed={pick === side}
              onClick={() => setPicks({ ...picks, [id]: side })}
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
              setResolved({ ...resolved, [id]: false });
              setPicks((previous) => {
                const next = { ...previous };
                delete next[id];
                return next;
              });
            }}
          >
            Thử lại
          </button>
        ) : (
          <button
            disabled={pick === undefined}
            onClick={() => setResolved({ ...resolved, [id]: true })}
          >
            Kết thúc phiên demo
          </button>
        )}
      </section>
    </div>
  );
}
