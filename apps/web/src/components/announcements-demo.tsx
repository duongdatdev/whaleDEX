'use client';
import { useEffect, useState } from 'react';
import { announcementsResponseSchema, type announcementSchema } from '@whaledex/shared';
import type { z } from 'zod';
import styles from './more-demo.module.css';
export function AnnouncementsDemo() {
  const [category, setCategory] = useState('Tất cả');
  const [news, setNews] = useState<z.infer<typeof announcementSchema>[]>([]);
  const [status, setStatus] = useState('Đang tải bản tin demo…');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      `/api/demo/announcements${category === 'Tất cả' ? '' : `?category=${encodeURIComponent(category)}`}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = announcementsResponseSchema.parse(await response.json());
        if (!controller.signal.aborted) {
          setNews(data.items);
          setStatus(data.items.length ? '' : 'Chưa có bản tin trong chủ đề này.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStatus('Chưa tải được bản tin demo. Chọn lại chủ đề để thử lại.');
      });
    return () => controller.abort();
  }, [category, revision]);
  return (
    <div className={`${styles.page} ${styles.news}`}>
      <nav className={styles.panel} aria-label="Chủ đề thông báo">
        {['Tất cả', 'Niêm yết', 'Ngừng niêm yết', 'Cập nhật'].map((value) => (
          <button
            key={value}
            aria-pressed={value === category}
            onClick={() => {
              setCategory(value);
              setNews([]);
              setStatus('Đang tải bản tin demo…');
              setRevision(revision + 1);
            }}
          >
            {value}
          </button>
        ))}
      </nav>
      <section className={styles.panel} aria-label="Bản tin demo">
        <p>Nội dung mẫu đã soạn sẵn để trình diễn, không phải thông báo vận hành.</p>
        <p role="status">{status}</p>
        {news.map((item) => (
          <details key={item.id}>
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
