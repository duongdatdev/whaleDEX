'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { leaderboardResponseSchema, type LeaderboardResponse } from '@whaledex/shared';
import styles from './leaderboard-demo.module.css';
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const columns = [
  ['equity', 'Giá trị tài khoản'],
  ['pnl', 'Lãi/lỗ'],
  ['roi', 'ROI'],
  ['volume', 'Khối lượng'],
] as const;
type SortKey = (typeof columns)[number][0];
export function LeaderboardDemo() {
  const [period, setPeriod] = useState('30');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({
    key: 'pnl',
    ascending: false,
  });
  const [size, setSize] = useState(10);
  const [cursor, setCursor] = useState<string>();
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const [result, setResult] = useState<LeaderboardResponse>();
  const [status, setStatus] = useState('Đang tải bảng demo…');
  function reset() {
    setResult(undefined);
    setStatus('Đang tải bảng demo…');
    setCursor(undefined);
    setHistory([]);
  }
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      period,
      q: query,
      sort: sort.key,
      direction: sort.ascending ? 'asc' : 'desc',
      limit: String(size),
    });
    if (cursor) params.set('cursor', cursor);
    void fetch(`/api/demo/leaderboard?${params}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = leaderboardResponseSchema.parse(await response.json());
        if (!controller.signal.aborted) {
          setResult(data);
          setStatus(data.rows.length ? '' : 'Không tìm thấy trader phù hợp.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStatus('Chưa tải được bảng xếp hạng demo. Thay đổi bộ lọc để thử lại.');
      });
    return () => controller.abort();
  }, [period, query, sort, size, cursor]);
  return (
    <section className={styles.panel} aria-label="Bảng xếp hạng demo">
      <div className={styles.toolbar}>
        <input
          type="search"
          aria-label="Tìm trader demo"
          maxLength={80}
          placeholder="Tìm trader demo…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            reset();
          }}
        />
        <Link href="/points">Điểm theo kỳ</Link>
        <select
          aria-label="Kỳ xếp hạng"
          value={period}
          onChange={(event) => {
            setPeriod(event.target.value);
            reset();
          }}
        >
          <option value="7">7 ngày</option>
          <option value="30">30 ngày</option>
        </select>
      </div>
      <p role="status">{status}</p>
      <div
        className={styles.table}
        role="region"
        aria-label="Kết quả xếp hạng có thể cuộn ngang"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Hạng</th>
              <th scope="col">Trader</th>
              {columns.map(([key, label]) => (
                <th
                  key={key}
                  scope="col"
                  aria-sort={
                    sort.key === key ? (sort.ascending ? 'ascending' : 'descending') : undefined
                  }
                >
                  <button
                    onClick={() => {
                      setSort({ key, ascending: sort.key === key && !sort.ascending });
                      reset();
                    }}
                  >
                    {label}
                    {sort.key === key && (
                      <span aria-hidden="true">{sort.ascending ? ' ↑' : ' ↓'}</span>
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result?.rows.map((row) => (
              <tr key={row.id}>
                <td>{row.rank}</td>
                <th scope="row">{row.name}</th>
                <td>{number.format(row.equity)}</td>
                <td className={row.pnl < 0 ? styles.loss : styles.gain}>
                  {number.format(row.pnl)}
                </td>
                <td className={row.roi < 0 ? styles.loss : styles.gain}>
                  {number.format(row.roi)}%
                </td>
                <td>{number.format(row.volume)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.pagination}>
        <label>
          Dòng mỗi trang{' '}
          <select
            value={size}
            onChange={(event) => {
              setSize(Number(event.target.value));
              reset();
            }}
          >
            <option>5</option>
            <option>10</option>
            <option>20</option>
          </select>
        </label>
        <output>
          {result
            ? result.rows.length
              ? `${history.length * size + 1}–${history.length * size + result.rows.length} / ${result.total}`
              : '0 / 0'
            : 'Đang tải'}
        </output>
        <button
          disabled={!history.length}
          aria-label="Trang trước"
          onClick={() => {
            setCursor(history.at(-1));
            setHistory(history.slice(0, -1));
            setResult(undefined);
            setStatus('Đang tải bảng demo…');
          }}
        >
          ‹
        </button>
        <button
          disabled={!result?.nextCursor}
          aria-label="Trang sau"
          onClick={() => {
            if (result?.nextCursor) {
              setHistory([...history, cursor]);
              setCursor(result.nextCursor);
              setResult(undefined);
              setStatus('Đang tải bảng demo…');
            }
          }}
        >
          ›
        </button>
      </div>
      <p className={styles.note}>
        Dữ liệu mẫu đã soạn sẵn, quy đổi theo DBUSDC. ROI = lãi/lỗ chia vốn đầu kỳ. Kỳ demo giả định
        không có nạp hoặc rút. Không phải xếp hạng ví Testnet.
      </p>
    </section>
  );
}
