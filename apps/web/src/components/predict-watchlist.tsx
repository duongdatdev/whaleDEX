'use client';

import Link from 'next/link';
import { PredictAssetIcon } from './predict-asset-icon';
import { useState, useSyncExternalStore } from 'react';
import { parsePredictMarketRoute, type PredictMarketRoute } from '../lib/predict-market-route';
import styles from './outcomes-discovery.module.css';

const storageKey = 'whaledex.predict.watchlist.v1';
const changeEvent = 'whaledex-predict-watchlist';
const empty = '[]';

function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener('storage', listener);
  };
}

function snapshot() {
  try {
    return window.localStorage.getItem(storageKey) ?? empty;
  } catch {
    return empty;
  }
}

function readSaved(raw: string): PredictMarketRoute[] {
  try {
    const saved: unknown = JSON.parse(raw);
    if (!Array.isArray(saved)) return [];
    return saved.flatMap((entry: unknown) => {
      if (!entry || typeof entry !== 'object') return [];
      const { marketId, underlying, expiry, strike } = entry as Record<string, unknown>;
      if (
        typeof marketId !== 'string' ||
        typeof underlying !== 'string' ||
        typeof expiry !== 'string' ||
        typeof strike !== 'string'
      ) {
        return [];
      }
      const market = parsePredictMarketRoute(marketId, { underlying, expiry, strike });
      return market ? [market] : [];
    });
  } catch {
    return [];
  }
}

function marketFields(market: PredictMarketRoute) {
  return {
    underlying: market.underlying,
    expiry: String(market.expiryMs),
    strike: String(market.strike),
  };
}

const marketKey = (market: PredictMarketRoute) => `${market.marketId}:${market.strike}`;

function useWatchlist() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const [error, setError] = useState(false);

  function toggle(market: PredictMarketRoute) {
    const current = readSaved(snapshot());
    const remaining = current.filter((entry) => marketKey(entry) !== marketKey(market));
    const next = remaining.length === current.length ? [market, ...current] : remaining;
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify(next.map((entry) => ({ marketId: entry.marketId, ...marketFields(entry) }))),
      );
      setError(false);
      window.dispatchEvent(new Event(changeEvent));
    } catch {
      setError(true);
    }
  }

  return { saved: readSaved(raw ?? empty), loading: raw === null, toggle, error };
}

const money = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const expiry = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'short',
});

export function WatchPredictMarket({ market }: { market: PredictMarketRoute }) {
  const { saved, toggle, error } = useWatchlist();
  const watching = saved.some((entry) => marketKey(entry) === marketKey(market));

  return (
    <div>
      <button type="button" aria-pressed={watching} onClick={() => toggle(market)}>
        Theo dõi {watching && <span aria-hidden="true">✓</span>}
      </button>
      {error && <p role="status">Không thể lưu vào danh sách theo dõi trên trình duyệt này.</p>}
    </div>
  );
}

export function PredictWatchlist() {
  const { saved, loading, toggle, error } = useWatchlist();

  return (
    <section className={styles.page} aria-labelledby="predict-watchlist-title">
      <Link href="/outcomes?view=crypto">Quay lại thị trường Crypto</Link>
      <header className={styles.header}>
        <div>
          <h1 id="predict-watchlist-title">Danh sách theo dõi</h1>
          <p className={styles.subtitle}>Các thị trường đã lưu trên trình duyệt này.</p>
        </div>
      </header>
      {error && <p role="status">Không thể cập nhật danh sách theo dõi.</p>}
      {loading ? (
        <p className={styles.watchlistEmpty} role="status">
          Đang đọc danh sách theo dõi…
        </p>
      ) : saved.length ? (
        <div className={styles.cards}>
          {saved.map((market) => {
            const params = new URLSearchParams({ ...marketFields(market), from: 'watchlist' });
            const href = `/outcomes/market/${market.marketId}?${params}`;
            const title = `${market.underlying} trên ${money.format(market.strike)} USD?`;
            return (
              <article className={styles.card} key={marketKey(market)}>
                <Link className={styles.marketTitle} href={href}>
                  <strong>
                    <PredictAssetIcon symbol={market.underlying} /> {title}
                  </strong>
                </Link>
                <p>Quyết toán {expiry.format(Number(market.expiryMs))} · UTC+7</p>
                <button
                  className={styles.secondary}
                  type="button"
                  aria-label={`Bỏ theo dõi ${title}`}
                  onClick={() => toggle(market)}
                >
                  Bỏ theo dõi
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <p className={styles.watchlistEmpty} role="status">
          Chưa có thị trường theo dõi. Mở chi tiết thị trường và chọn Theo dõi.
        </p>
      )}
    </section>
  );
}
