'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatUnits } from '../lib/amounts';
import { useDemoWallet } from './demo-wallet';
import styles from './more-demo.module.css';

export function DemoSessionExplorer() {
  const [wallet] = useDemoWallet();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const orders = wallet.orders.slice().reverse();
  const swaps = wallet.swaps.slice().reverse();
  const rows = [
    ...orders.map((order) => ({
      id: `spot-${order.id}`,
      summary: `${order.side === 'buy' ? 'Mua' : 'Bán'} ${formatUnits(order.quantity, 1)} SUI · ${order.type}`,
      details:
        order.status === 'open'
          ? `Còn ${formatUnits(order.remaining, 1)} SUI đang mở`
          : order.status === 'filled'
            ? 'Đã khớp đủ'
            : 'Đã hủy phần còn lại',
      fills: order.fills,
    })),
    ...swaps.map((swap) => ({
      id: `swap-${swap.id}`,
      summary: `Đổi ${formatUnits(swap.amount, swap.from === 'SUI' ? 9 : 6)} ${swap.from}`,
      details: `Nhận ${formatUnits(swap.received, swap.to === 'SUI' ? 9 : 6)} ${swap.to}`,
      fills: [],
    })),
  ];
  const visible = search ? rows.filter(({ id }) => id === search) : rows.slice(0, 30);
  return (
    <div className={styles.page}>
      <form
        className={styles.toolbar}
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(query.trim().toLowerCase());
        }}
      >
        <input
          aria-label="Mã hoạt động mô phỏng"
          placeholder="spot-1 hoặc swap-1"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit">Tra cứu</button>
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setSearch('');
          }}
        >
          Hoạt động gần đây
        </button>
        <Link href="/explorer">Explorer Testnet</Link>
      </form>
      <section className={styles.panel}>
        <h2>Hoạt động mô phỏng</h2>
        {visible.length === 0 && (
          <p role="status">
            {search
              ? 'Không tìm thấy mã hoạt động trong phiên này.'
              : 'Chưa có hoạt động. Hãy thử '}
            {!search && (
              <>
                <Link href="/trade?mode=demo">đặt lệnh Spot</Link> hoặc{' '}
                <Link href="/swap?mode=demo">đổi token</Link>.
              </>
            )}
          </p>
        )}
        {visible.map((row) => (
          <details key={row.id} open={search ? true : undefined}>
            <summary>
              {row.id} · {row.summary}
            </summary>
            <p>{row.details}</p>
            {row.fills.length > 0 && (
              <ul>
                {row.fills.map((fill, index) => (
                  <li key={index}>
                    {formatUnits(fill.quantity, 1)} SUI tại {formatUnits(fill.price, 4)} DBUSDC/SUI
                    · Nhịp {fill.tick}
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}
      </section>
    </div>
  );
}
