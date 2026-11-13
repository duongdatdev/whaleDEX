'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import {
  checkPriceAlerts,
  priceAlertDirection,
  priceAlertList,
  type PriceAlert,
} from '../lib/price-alerts';
import type { SpotMarketData } from '../lib/spot-market-data';
import styles from './price-alerts.module.css';

const storageKey = 'whaledex:price-alerts:v1';
const formatPrice = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 15 });

function snapshot() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) listener();
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener(storageKey, listener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(storageKey, listener);
  };
}

function readAlerts(raw: string | null): PriceAlert[] {
  try {
    return priceAlertList.parse(JSON.parse(raw ?? '[]'));
  } catch {
    return [];
  }
}

function saveAlerts(alerts: PriceAlert[]) {
  localStorage.setItem(storageKey, JSON.stringify(alerts));
  window.dispatchEvent(new Event(storageKey));
}

function useAlerts() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(() => readAlerts(raw), [raw]);
}

export function PriceAlertMonitor() {
  const monitoring = useAlerts().some((alert) => !alert.hit);
  const [triggeredCount, setTriggeredCount] = useState(0);

  useEffect(() => {
    if (!monitoring) return;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const response = await fetch('/api/spot-market?interval=1m', {
          signal: request.signal,
        });
        if (!response.ok) return;
        const { trades } = (await response.json()) as SpotMarketData;
        if (!trades?.length || request.signal.aborted) return;

        const alerts = readAlerts(snapshot());
        const updated = checkPriceAlerts(alerts, trades);
        const hits = updated.filter((alert, index) => alert !== alerts[index]);
        if (hits.length) {
          saveAlerts(updated);
          setTriggeredCount((previous) => previous + hits.length);
        }
      } catch {
        // Retry when the indexer or browser storage is available again.
      } finally {
        if (!request.signal.aborted) timer = setTimeout(poll, 15_000);
      }
    }

    void poll();
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  }, [monitoring]);

  return (
    <div className={styles.notice} role="status">
      {triggeredCount > 0 && (
        <>
          <Link href="/alerts" onClick={() => setTriggeredCount(0)}>
            {triggeredCount} cảnh báo giá đã chạm ngưỡng
          </Link>
          <button className="btn btn-secondary" type="button" onClick={() => setTriggeredCount(0)}>
            Đóng
          </button>
        </>
      )}
    </div>
  );
}

export function PriceAlerts({ demo = false }: { demo?: boolean }) {
  const savedAlerts = useAlerts();
  const [demoAlerts, setDemoAlerts] = useState<PriceAlert[]>([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'monitoring' | 'hit'>('all');
  const [lastPrice, setLastPrice] = useState<number>();
  const alerts = demo ? demoAlerts : savedAlerts;
  const hitCount = alerts.filter((alert) => alert.hit).length;
  const visibleAlerts = alerts.filter(
    (alert) => filter === 'all' || (filter === 'hit' ? !!alert.hit : !alert.hit),
  );

  function update(alerts: PriceAlert[]) {
    if (demo) {
      setDemoAlerts(alerts);
      setError('');
      return true;
    }
    try {
      saveAlerts(alerts);
      setError('');
      return true;
    } catch {
      setError('Trình duyệt không lưu được cảnh báo. Hãy thử lại.');
      return false;
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const direction = priceAlertDirection.parse(form.get('direction'));
    const target = Number(form.get('target'));
    if (!Number.isFinite(target) || target <= 0) {
      setError('Nhập ngưỡng giá lớn hơn 0.');
      return;
    }
    const alert = { id: crypto.randomUUID(), direction, target, createdAt: Date.now() };
    if (update([alert, ...(demo ? demoAlerts : readAlerts(snapshot()))])) {
      event.currentTarget.reset();
      setFilter('all');
    }
  }

  return (
    <>
      <dl className={styles.summary}>
        <div>
          <dt>Cặp theo dõi</dt>
          <dd>SUI / DBUSDC</dd>
        </div>
        <div>
          <dt>Còn theo dõi</dt>
          <dd>{alerts.length - hitCount}</dd>
        </div>
        <div>
          <dt>Đã chạm ngưỡng</dt>
          <dd>{hitCount}</dd>
        </div>
      </dl>
      <div className={styles.workspace}>
        <section className={styles.panel} aria-labelledby="new-price-alert">
          <h2 id="new-price-alert">Tạo cảnh báo</h2>
          <form className={styles.form} onSubmit={create}>
            <label>
              Điều kiện
              <select name="direction">
                <option value="above">Giá bằng hoặc cao hơn</option>
                <option value="below">Giá bằng hoặc thấp hơn</option>
              </select>
            </label>
            <label>
              Ngưỡng giá (DBUSDC)
              <input name="target" type="number" inputMode="decimal" min="0" step="any" required />
            </label>
            <button className="btn btn-primary" type="submit">
              Lưu cảnh báo
            </button>
          </form>
          <p>
            {demo
              ? 'Cảnh báo demo đặt lại khi tải lại trang.'
              : 'Cảnh báo được lưu trên trình duyệt này. Hãy giữ WhaleDEX mở để theo dõi.'}
          </p>
          {demo && (
            <div className={styles.sample}>
              <p>
                Giá khớp mẫu:{' '}
                {lastPrice === undefined ? '—' : formatPrice.format(lastPrice) + ' DBUSDC'}
              </p>
              {[1.5, 2.5, 3.5].map((price, index) => (
                <button
                  key={price}
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setLastPrice(price);
                    setDemoAlerts((previous) =>
                      checkPriceAlerts(previous, [
                        { id: 'demo-' + index, time: Date.now(), price, size: 1, side: 'buy' },
                      ]),
                    );
                  }}
                >
                  {formatPrice.format(price)} DBUSDC
                </button>
              ))}
            </div>
          )}
        </section>
        <section className={styles.panel} aria-labelledby="saved-price-alerts">
          <h2 id="saved-price-alerts">Cảnh báo của bạn</h2>
          <div className={styles.filters} role="group" aria-label="Lọc cảnh báo">
            {(
              [
                ['all', 'Tất cả'],
                ['monitoring', 'Còn theo dõi'],
                ['hit', 'Đã chạm ngưỡng'],
              ] as const
            ).map(([value, label]) => (
              <button
                type="button"
                key={value}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {visibleAlerts.length ? (
            <ul className={styles.list}>
              {visibleAlerts.map((alert) => (
                <li key={alert.id}>
                  <div>
                    <strong>
                      SUI {alert.direction === 'above' ? '≥' : '≤'}{' '}
                      {formatPrice.format(alert.target)} DBUSDC
                    </strong>
                    <p className={alert.hit ? styles.hit : undefined}>
                      {alert.hit
                        ? `Đã chạm ngưỡng ở ${formatPrice.format(alert.hit.price)} DBUSDC lúc ${new Date(alert.hit.time).toLocaleString('vi-VN')}`
                        : 'Đang theo dõi'}
                    </p>
                  </div>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    aria-label={`Xóa cảnh báo SUI ${alert.direction === 'above' ? 'từ' : 'tối đa'} ${formatPrice.format(alert.target)} DBUSDC`}
                    onClick={() =>
                      update(
                        (demo ? demoAlerts : readAlerts(snapshot())).filter(
                          ({ id }) => id !== alert.id,
                        ),
                      )
                    }
                  >
                    Xóa
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>{alerts.length ? 'Không có cảnh báo trong nhóm này.' : 'Chưa có cảnh báo nào.'}</p>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
      </div>
    </>
  );
}
