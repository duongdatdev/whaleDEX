'use client';

import { useEffect, useState } from 'react';
import { activityLeaderboardSchema, type ActivityLeaderboard } from '@whaledex/shared';
import styles from './activity-leaderboard.module.css';

const volumeFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 9 });
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

export function ActivityLeaderboard() {
  const [period, setPeriod] = useState<'7' | '30'>('30');
  const [load, setLoad] = useState<{
    period: '7' | '30';
    status: string;
    result?: ActivityLeaderboard;
  }>({ period: '30', status: 'Đang tải dữ liệu khớp…' });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/application/activity-leaderboard?period=${period}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = activityLeaderboardSchema.parse(await response.json());
        if (controller.signal.aborted) return;
        setLoad({
          period,
          status: data.rows.length ? '' : 'Chưa có khớp được lập chỉ mục trong kỳ này.',
          result: data,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoad({ period, status: 'Không tải được hoạt động DeepBook Testnet.' });
      });
    return () => controller.abort();
  }, [period, reload]);
  const current = load.period === period ? load : undefined;
  const result = current?.result;
  const status = current?.status ?? 'Đang tải dữ liệu khớp…';

  return (
    <section className={styles.panel} aria-label="Xếp hạng hoạt động DeepBook Testnet">
      <div className={styles.toolbar}>
        <label htmlFor="activity-period">Kỳ xếp hạng</label>
        <select
          id="activity-period"
          value={period}
          onChange={(event) => setPeriod(event.target.value as '7' | '30')}
        >
          <option value="7">7 ngày</option>
          <option value="30">30 ngày</option>
        </select>
        <span>SUI / DBUSDC · DeepBook Testnet</span>
      </div>

      <p className={styles.status} role="status">
        {status}
        {status.includes('Không tải được') && (
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            Thử lại
          </button>
        )}
      </p>

      {result && result.rows.length > 0 && (
        <>
          <div
            className={styles.tableWrap}
            role="region"
            aria-label="Kết quả có thể cuộn ngang"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Hạng</th>
                  <th scope="col">BalanceManager</th>
                  <th scope="col">Khối lượng cơ sở (SUI)</th>
                  <th scope="col">Lượt khớp quan sát</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.managerId}>
                    <td>{row.rank}</td>
                    <th scope="row" title={row.managerId}>
                      <code>
                        {row.managerId.slice(0, 10)}…{row.managerId.slice(-6)}
                      </code>
                    </th>
                    <td>{volumeFormat.format(row.baseVolume)}</td>
                    <td>{row.fills}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.sourceTime}>
            Khớp gần nhất trong kết quả:{' '}
            {result.sourceUpdatedAt
              ? timeFormat.format(result.sourceUpdatedAt) + ' UTC'
              : 'không có'}
          </p>
        </>
      )}

      <p className={styles.note}>
        Bảng xếp hạng nhóm theo BalanceManager xuất hiện trong tối đa 100 khớp mới nhất mà DeepBook
        indexer trả về trong kỳ. Khối lượng là tổng base volume SUI của các khớp được quan sát. Kết
        quả có thể bị cắt khi kỳ có hơn 100 khớp; không bao gồm thị trường khác, không gắn
        BalanceManager với ví và không tính PnL.
        {result?.mayBeTruncated && ' Đã chạm giới hạn 100 khớp; dữ liệu kỳ này có thể chưa đầy đủ.'}
      </p>
    </section>
  );
}
