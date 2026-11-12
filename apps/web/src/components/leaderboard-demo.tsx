'use client';

import Link from 'next/link';
import { useState } from 'react';
import styles from './leaderboard-demo.module.css';

const traders = [
  ['Trader A', 16000, 240, 1240, 82500, 260000],
  ['Trader B', 17500, 340, 980, 61000, 210000],
  ['Trader C', 12500, 150, 810, 49000, 181000],
  ['Trader D', 9100, 310, 720, 44500, 156000],
  ['Trader E', 8200, 90, 650, 52000, 129000],
  ['Trader F', 19300, -80, 590, 29000, 134000],
  ['Trader G', 7300, 175, 510, 29000, 98000],
  ['Trader H', 5400, 102, 390, 21000, 85200],
  ['Trader I', 4600, 47, 320, 19000, 71000],
  ['Trader J', 6650, 88, 275, 17500, 59400],
  ['Trader K', 3900, -25, 180, 13000, 47000],
  ['Trader L', 3150, 53, -90, 9900, 38100],
] as const;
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
  const [page, setPage] = useState(0);
  const ranked = traders
    .map(([name, equity, weekPnl, monthPnl, weekVolume, monthVolume]) => {
      const pnl = period === '7' ? weekPnl : monthPnl;
      return {
        name,
        equity,
        pnl,
        roi: (pnl / (equity - pnl)) * 100,
        volume: period === '7' ? weekVolume : monthVolume,
      };
    })
    .sort((a, b) => (sort.ascending ? a[sort.key] - b[sort.key] : b[sort.key] - a[sort.key]));
  const matches = ranked
    .map((row, index) => ({ ...row, rank: index + 1 }))
    .filter((row) => row.name.toLowerCase().includes(query.trim().toLowerCase()));
  const start = page * size;
  const visible = matches.slice(start, start + size);

  return (
    <section className={styles.panel} aria-label="Bảng xếp hạng demo">
      <div className={styles.toolbar}>
        <input
          type="search"
          aria-label="Tìm trader demo"
          placeholder="Tìm trader demo…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        <Link href="/points">Điểm theo kỳ</Link>
        <select
          aria-label="Kỳ xếp hạng"
          value={period}
          onChange={(event) => {
            setPeriod(event.target.value);
            setPage(0);
          }}
        >
          <option value="7">7 ngày</option>
          <option value="30">30 ngày</option>
        </select>
      </div>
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
                      setPage(0);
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
            {visible.map((row) => (
              <tr key={row.name}>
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
            {!visible.length && (
              <tr>
                <td colSpan={6}>Không tìm thấy trader phù hợp.</td>
              </tr>
            )}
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
              setPage(0);
            }}
          >
            <option>5</option>
            <option>10</option>
            <option>20</option>
          </select>
        </label>
        <output>
          {visible.length ? `${start + 1}–${start + visible.length} / ${matches.length}` : '0 / 0'}
        </output>
        <button disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Trang trước">
          ‹
        </button>
        <button
          disabled={start + size >= matches.length}
          onClick={() => setPage(page + 1)}
          aria-label="Trang sau"
        >
          ›
        </button>
      </div>
      <p className={styles.note}>
        Số tiền quy đổi theo DBUSDC. ROI tính từ lãi/lỗ chia cho vốn đầu kỳ. Kỳ demo giả định không
        có nạp hoặc rút.
      </p>
    </section>
  );
}
