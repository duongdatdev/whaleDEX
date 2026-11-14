'use client';

import { useState } from 'react';
import styles from './more-demo.module.css';

const transactions = [
  {
    id: 'TX-DEMO-104',
    checkpoint: 1004,
    action: 'Đặt lệnh',
    user: 'VÍ-DEMO-A',
    time: '09:24',
    detail: 'Mua giới hạn 10 SUI tại 1,50 DBUSDC.',
  },
  {
    id: 'TX-DEMO-103',
    checkpoint: 1004,
    action: 'Khớp lệnh',
    user: 'VÍ-DEMO-B',
    time: '09:24',
    detail: 'Khớp 4 SUI tại 1,50 DBUSDC.',
  },
  {
    id: 'TX-DEMO-102',
    checkpoint: 1003,
    action: 'Hủy lệnh',
    user: 'VÍ-DEMO-A',
    time: '09:22',
    detail: 'Hủy phần 6 SUI còn mở.',
  },
  {
    id: 'TX-DEMO-101',
    checkpoint: 1002,
    action: 'Nạp tài sản',
    user: 'VÍ-DEMO-C',
    time: '09:19',
    detail: 'Nạp 50 DBUSDC vào tài khoản giao dịch.',
  },
];
const checkpoints = [...new Set(transactions.map((tx) => tx.checkpoint))];

export function ExplorerDemo() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const matches = transactions.filter((tx) =>
    Object.values(tx)
      .join(' ')
      .toLocaleLowerCase('vi')
      .includes(query.trim().toLocaleLowerCase('vi')),
  );
  const detail = matches.find((tx) => tx.id === selected);
  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <input
          type="search"
          aria-label="Tra cứu giao dịch demo"
          placeholder="Số checkpoint, mã giao dịch hoặc ví…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected('');
          }}
        />
        <a href="https://suiscan.xyz/testnet/home">Mở Sui Explorer Testnet</a>
      </div>
      <div className={styles.grid}>
        <section className={styles.panel}>
          <h2>Checkpoint gần đây</h2>
          <div className={styles.table}>
            <table>
              <thead>
                <tr>
                  <th>Checkpoint</th>
                  <th>Giờ mô phỏng</th>
                  <th>Giao dịch</th>
                </tr>
              </thead>
              <tbody>
                {checkpoints
                  .filter((id) => matches.some((tx) => tx.checkpoint === id))
                  .map((id) => (
                    <tr key={id}>
                      <th scope="row">
                        <button
                          onClick={() => {
                            setQuery(String(id));
                            setSelected('');
                          }}
                        >
                          #{id}
                        </button>
                      </th>
                      <td>{transactions.find((tx) => tx.checkpoint === id)?.time}</td>
                      <td>{transactions.filter((tx) => tx.checkpoint === id).length}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className={styles.panel}>
          <h2>Giao dịch gần đây</h2>
          <div className={styles.table}>
            <table>
              <thead>
                <tr>
                  <th>Mã demo</th>
                  <th>Thao tác</th>
                  <th>Checkpoint</th>
                  <th>Ví mẫu</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((tx) => (
                  <tr key={tx.id}>
                    <th scope="row">
                      <button
                        aria-expanded={tx.id === selected}
                        onClick={() => setSelected(tx.id === selected ? '' : tx.id)}
                      >
                        {tx.id}
                      </button>
                    </th>
                    <td>{tx.action}</td>
                    <td>{tx.checkpoint}</td>
                    <td>{tx.user}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!matches.length && <p role="status">Không tìm thấy giao dịch demo phù hợp.</p>}
        </section>
      </div>
      {detail && (
        <section
          className={`${styles.panel} ${styles.detail}`}
          aria-label="Chi tiết giao dịch demo"
        >
          <h2>{detail.id}</h2>
          <p>{detail.detail}</p>
          <p>
            Đã xác nhận trong mô phỏng · Checkpoint #{detail.checkpoint} · {detail.time}
          </p>
        </section>
      )}
    </div>
  );
}
