'use client';

import { useState } from 'react';
import styles from './more-demo.module.css';

const news = [
  {
    title: 'Mở phiên giao dịch SUI/DBUSDC',
    kind: 'Niêm yết',
    date: '2026-12-07',
    excerpt: 'Cặp SUI/DBUSDC sẵn sàng trong phiên trình diễn.',
    body: 'Dùng màn Trade demo để xem biểu đồ, sổ lệnh và thử phiếu đặt lệnh.',
  },
  {
    title: 'Cập nhật lịch sử giao dịch',
    kind: 'Cập nhật',
    date: '2026-12-05',
    excerpt: 'Bổ sung thông tin về lượt khớp và số lượng còn lại.',
    body: 'Mở chi tiết lệnh để xem số lượng đặt, đã khớp và còn lại trong ví dụ mẫu.',
  },
  {
    title: 'Kết thúc phiên thị trường thử nghiệm cũ',
    kind: 'Ngừng niêm yết',
    date: '2026-12-03',
    excerpt: 'Phiên mẫu SUI/DEMO đã kết thúc.',
    body: 'Bản tin minh họa cách trình bày thông báo khi một thị trường thử nghiệm ngừng nhận lệnh.',
  },
];
export function AnnouncementsDemo() {
  const [category, setCategory] = useState('Tất cả');
  return (
    <div className={`${styles.page} ${styles.news}`}>
      <nav className={styles.panel} aria-label="Chủ đề thông báo">
        {['Tất cả', 'Niêm yết', 'Ngừng niêm yết', 'Cập nhật'].map((value) => (
          <button key={value} aria-pressed={value === category} onClick={() => setCategory(value)}>
            {value}
          </button>
        ))}
      </nav>
      <section className={styles.panel} aria-label="Bản tin demo">
        {news
          .filter((item) => category === 'Tất cả' || item.kind === category)
          .map((item) => (
            <details key={item.title}>
              <summary>
                <strong>{item.title}</strong>
                <small>{item.excerpt}</small>
                <small>
                  <time dateTime={item.date}>{item.date.split('-').reverse().join('/')}</time> ·{' '}
                  {item.kind}
                </small>
              </summary>
              <p>{item.body}</p>
            </details>
          ))}
      </section>
    </div>
  );
}
