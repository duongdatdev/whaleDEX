import type { ReactNode } from 'react';
import styles from './spot-order-book.module.css';

type Level = { price: number; size: number };
const number = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 10 });

function levels(entries: Level[], side: 'bid' | 'ask') {
  let total = 0;
  return [...entries]
    .sort((a, b) => (side === 'bid' ? b.price - a.price : a.price - b.price))
    .map((level) => {
      total += level.size;
      return { ...level, total };
    });
}

export function SpotOrderBook({
  bids,
  asks,
  last,
  demo = false,
  baseSymbol = 'SUI',
  quoteSymbol = 'DBUSDC',
}: {
  bids: Level[];
  asks: Level[];
  last?: ReactNode;
  demo?: boolean;
  baseSymbol?: string;
  quoteSymbol?: string;
}) {
  const buys = levels(bids, 'bid');
  const sells = levels(asks, 'ask');
  const max = Math.max(buys.at(-1)?.total ?? 0, sells.at(-1)?.total ?? 0);
  const spread = sells[0] && buys[0] ? sells[0].price - buys[0].price : undefined;
  function rows(entries: typeof buys, side: 'bid' | 'ask') {
    return (
      <tbody aria-label={side === 'bid' ? 'Bên mua' : 'Bên bán'}>
        {entries.length ? (
          entries.map(({ price, size, total }, index) => (
            <tr key={index} className={side === 'bid' ? styles.bid : styles.ask}>
              <td>{number.format(price)}</td>
              <td>{number.format(size)}</td>
              <td className={styles.depth}>
                <span aria-hidden="true" style={{ width: max ? (total / max) * 100 + '%' : 0 }} />
                {number.format(total)}
              </td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={3}>Chưa có thanh khoản {side === 'bid' ? 'mua' : 'bán'}.</td>
          </tr>
        )}
      </tbody>
    );
  }
  return (
    <table
      className={styles.book}
      aria-label={demo ? 'Sổ lệnh giả lập' : `Sổ lệnh ${baseSymbol} / ${quoteSymbol}`}
    >
      <thead>
        <tr>
          <th scope="col">Giá ({quoteSymbol})</th>
          <th scope="col">SL ({baseSymbol})</th>
          <th scope="col">Tổng ({baseSymbol})</th>
        </tr>
      </thead>
      {rows(sells.reverse(), 'ask')}
      <tbody>
        <tr>
          <td colSpan={3} className={styles.mid}>
            {last}
            <span>Chênh lệch mua/bán</span>{' '}
            {spread === undefined ? '—' : number.format(spread) + ` ${quoteSymbol}`}
          </td>
        </tr>
      </tbody>
      {rows(buys, 'bid')}
    </table>
  );
}
