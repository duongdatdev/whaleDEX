'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MARKETS, type MarketId, type MarketSnapshot } from '../lib/deepbook';
import styles from './spot-market-header.module.css';

const number = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 10 });
const percent = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 3 });
const clock = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function shortPool(pool: string) {
  return `${pool.slice(0, 8)}…${pool.slice(-6)}`;
}

export function SpotMarketHeader({
  marketId,
  market,
  marketError = false,
  live = false,
  now,
  onRefresh,
  onMarketChange,
}: {
  marketId: MarketId;
  market?: MarketSnapshot;
  marketError?: boolean;
  live?: boolean;
  now: number;
  onRefresh: () => void;
  onMarketChange?: (marketId: MarketId) => void;
}) {
  const definition = MARKETS[marketId];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const bid = market?.book.bid_prices[0];
  const ask = market?.book.ask_prices[0];
  const mid = bid !== undefined && ask !== undefined ? (bid + ask) / 2 : undefined;
  const spread = bid !== undefined && ask !== undefined ? ask - bid : undefined;
  const spreadPct =
    spread !== undefined && mid !== undefined && mid > 0 ? (spread / mid) * 100 : undefined;
  const stale = !!market && !marketError && now - market.updatedAt > 30_000;
  const readable = !marketError && !!market;

  const results = useMemo(() => {
    const needle = query
      .replace(/\s*\/\s*/g, ' ')
      .trim()
      .toLowerCase();
    return Object.values(MARKETS).filter(
      (pair) =>
        !needle || `${pair.base.symbol} ${pair.quote.symbol}`.toLowerCase().includes(needle),
    );
  }, [query]);

  function pick(next: MarketId) {
    setOpen(false);
    setQuery('');
    trigger.current?.focus();
    if (next !== marketId) onMarketChange?.(next);
  }

  return (
    <header className={styles.header} aria-label="Thông tin thị trường">
      <div
        className={styles.pairGroup}
        ref={root}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            event.preventDefault();
            setOpen(false);
            trigger.current?.focus();
          }
        }}
      >
        <span className={styles.coin} aria-hidden="true">
          {definition.base.symbol.slice(0, 1)}
        </span>
        {onMarketChange ? (
          <h1 className={styles.pairHeading}>
            <button
              id="trade-market-picker"
              ref={trigger}
              type="button"
              className={styles.pairButton}
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-haspopup="dialog"
            >
              <span className={styles.pair}>
                {definition.base.symbol} / {definition.quote.symbol}
              </span>
              <span className={styles.caret} aria-hidden="true">
                ▾
              </span>
            </button>
          </h1>
        ) : (
          <h1 className={styles.pairHeading}>
            <span className={styles.pair}>
              {definition.base.symbol} / {definition.quote.symbol}
            </span>
          </h1>
        )}
        <a
          className={styles.badge}
          href={`https://suiscan.xyz/testnet/object/${definition.pool}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Thông tin pool Spot trên SuiScan"
        >
          Spot ↗
        </a>
        {open && onMarketChange && (
          <div className={styles.menu} role="dialog" aria-label="Chọn cặp giao dịch">
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm cặp giao dịch"
              aria-label="Tìm cặp giao dịch"
              className={styles.search}
            />
            {results.length ? (
              <ul className={styles.list}>
                {results.map((pair) => (
                  <li key={pair.key}>
                    <button
                      type="button"
                      className={styles.item}
                      aria-current={pair.key === marketId ? 'true' : undefined}
                      onClick={() => pick(pair.key)}
                    >
                      <strong>
                        {pair.base.symbol} / {pair.quote.symbol}
                      </strong>
                      <code>{shortPool(pair.pool)}</code>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>Không có cặp phù hợp với từ khóa {query}.</p>
            )}
          </div>
        )}
      </div>

      <dl className={styles.stats}>
        {readable && (
          <>
            <div>
              <dt>Mua cao nhất</dt>
              <dd className="spot-bid">{bid === undefined ? '—' : number.format(bid)}</dd>
            </div>
            <div>
              <dt>Bán thấp nhất</dt>
              <dd className="spot-ask">{ask === undefined ? '—' : number.format(ask)}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Giá giữa sổ lệnh</dt>
          <dd>
            {readable && mid !== undefined
              ? `${number.format(mid)} ${definition.quote.symbol}`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Chênh lệch mua/bán</dt>
          <dd>
            {readable && spread !== undefined && spreadPct !== undefined
              ? `${number.format(spread)} · ${percent.format(spreadPct)}%`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Cập nhật</dt>
          <dd>
            {readable && market ? (
              <time dateTime={new Date(market.updatedAt).toISOString()}>
                {clock.format(market.updatedAt)} UTC+7{stale ? ' · Dữ liệu cũ' : ''}
              </time>
            ) : (
              '—'
            )}
          </dd>
        </div>
      </dl>

      <div className={styles.statusGroup}>
        <span className={styles.live} data-live={live}>
          {live ? '● Live' : '○ Dự phòng'}
        </span>
        <button
          type="button"
          className={styles.refresh}
          onClick={onRefresh}
          aria-label="Làm mới thị trường"
          title="Làm mới thị trường"
        >
          ↻
        </button>
      </div>
    </header>
  );
}
