'use client';

import { useState } from 'react';
import styles from './more-demo.module.css';
import { pointsLedgerSchema } from '@whaledex/shared';
import { useSandbox } from '../lib/use-sandbox';

export function PointsDemo() {
  const { data, pending, error, request } = useSandbox('demo/points', pointsLedgerSchema);
  const total = data?.total ?? 0;
  const periods =
    data?.entries.map((entry) => ({
      name: entry.period,
      points: entry.points,
      status: entry.finalized ? 'Đã chốt' : 'Đang tính',
    })) ?? [];
  const [finalized, setFinalized] = useState(false);
  const [notice, setNotice] = useState('');
  function download() {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 440;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setNotice('Trình duyệt không tạo được ảnh.');
      return;
    }
    ctx.fillStyle = '#0c1821';
    ctx.fillRect(0, 0, 640, 440);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '32px system-ui';
    ctx.fillText('WhaleDEX · Điểm demo', 320, 95);
    ctx.fillStyle = '#84e5e5';
    ctx.font = '94px system-ui';
    ctx.fillText(String(total), 320, 235);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '24px system-ui';
    ctx.fillText('Hạng 4 · Bạc', 320, 340);
    const link = document.createElement('a');
    link.download = 'whaledex-diem-demo.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    setNotice('Đã tạo ảnh điểm demo.');
  }
  return (
    <div className={`${styles.page} ${styles.points}`}>
      <div>
        <p>Điểm sandbox từ dữ liệu mẫu và điểm danh, không có giá trị quy đổi.</p>
        {pending && <p role="status">Đang tải sổ điểm…</p>}
        {error && (
          <p role="alert">
            {error} <button onClick={() => void request()}>Tải lại</button>
          </p>
        )}
        <button disabled={pending} onClick={() => void request('/checkin')}>
          Điểm danh demo hôm nay
        </button>
        <div className={styles.metrics}>
          {[
            ['Tổng điểm', data ? total : 'Chưa tải'],
            ['Hạng mẫu', '4'],
            ['Hạng thưởng', 'Bạc'],
          ].map(([label, value]) => (
            <div key={label} className={styles.panel}>
              <span className={styles.muted}>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <section className={styles.panel}>
          <h2>Lịch sử theo kỳ</h2>
          <button aria-pressed={finalized} onClick={() => setFinalized(!finalized)}>
            Chỉ kỳ đã chốt
          </button>
          <div className={styles.table}>
            <table>
              <thead>
                <tr>
                  <th>Kỳ</th>
                  <th>Điểm</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {periods
                  .filter((row) => !finalized || row.status === 'Đã chốt')
                  .map((row) => (
                    <tr key={row.name}>
                      <th scope="row">{row.name}</th>
                      <td>{row.points}</td>
                      <td>{row.status}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <section className={`${styles.panel} ${styles.share}`}>
        <h2>Chia sẻ điểm demo</h2>
        <div>
          WhaleDEX<strong>{total}</strong>Hạng 4 · Bạc
        </div>
        <button onClick={download} disabled={!data || pending}>
          Lưu ảnh PNG
        </button>
        {notice && <p role="status">{notice}</p>}
      </section>
    </div>
  );
}
