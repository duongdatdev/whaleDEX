'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { alertResponseSchema } from '@whaledex/shared';
import { checkPriceAlerts, priceAlertList, type PriceAlert } from '../lib/price-alerts';
import styles from './price-alerts.module.css';
import { applicationRequest } from '../lib/application-client';
import { useDemoClock } from './demo-wallet';
import { stepDemoTrading } from '../lib/demo-spot-orders';

const formatPrice = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 15 });
const legacyStorageKey = 'whaledex:price-alerts:v1';
type AlertSyncStatus = {
  status: 'current' | 'delayed' | 'gap' | 'unknown';
  lastCheckedAt: number | null;
  cursorAt: number | null;
  gap: { from: number; to: number } | null;
};

async function requestAlertSync(): Promise<AlertSyncStatus> {
  const response = await applicationRequest('alerts/status');
  if (!response.ok) throw new Error('ALERT_SYNC_UNAVAILABLE');
  const value: unknown = await response.json();
  if (!value || typeof value !== 'object') throw new Error('INVALID_ALERT_SYNC');
  const sync = value as Partial<AlertSyncStatus>;
  const gapValid =
    sync.gap === null ||
    (typeof sync.gap === 'object' &&
      sync.gap !== null &&
      Number.isFinite(sync.gap.from) &&
      Number.isFinite(sync.gap.to));
  if (
    !['current', 'delayed', 'gap', 'unknown'].includes(sync.status ?? '') ||
    !(sync.lastCheckedAt === null || Number.isFinite(sync.lastCheckedAt)) ||
    !(sync.cursorAt === null || Number.isFinite(sync.cursorAt)) ||
    !gapValid
  )
    throw new Error('INVALID_ALERT_SYNC');
  return sync as AlertSyncStatus;
}

async function requestAlerts(method = 'GET', id?: string, input?: unknown) {
  const response = await applicationRequest(`alerts${id ? '/' + id : ''}`, {
    method,
    headers: input ? { 'Content-Type': 'application/json' } : undefined,
    body: input ? JSON.stringify(input) : undefined,
  });
  if (!response.ok) throw new Error('Không tải được cảnh báo từ máy chủ. Hãy thử lại.');
  return alertResponseSchema.parse(await response.json()).alerts;
}

export function PriceAlertMonitor() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let active = true;
    async function poll() {
      try {
        const alerts = await requestAlerts();
        if (active) setCount(alerts.filter((alert) => alert.hit).length);
      } catch {
        /* The Alerts page exposes service failures. */
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <div className={styles.notice} role="status">
      {count > 0 && (
        <>
          <Link href="/alerts">{count} cảnh báo giá đã chạm ngưỡng</Link>
          <button className="btn btn-secondary" type="button" onClick={() => setCount(0)}>
            Đóng
          </button>
        </>
      )}
    </div>
  );
}

export function PriceAlerts({ demo = false }: { demo?: boolean }) {
  const [wallet, setWallet] = useDemoClock(demo);
  const [liveAlerts, setAlerts] = useState<PriceAlert[]>([]);
  const alerts = demo ? wallet.alerts : liveAlerts;
  const [loading, setLoading] = useState(!demo);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [syncStatus, setSyncStatus] = useState<AlertSyncStatus | null>(null);
  const [filter, setFilter] = useState<'all' | 'monitoring' | 'hit'>('all');
  const [lastPrice, setLastPrice] = useState<number>();
  const requestVersion = useRef(0);
  const loadVersion = useRef(0);
  const mutationPending = useRef(false);
  useEffect(() => {
    if (demo) return;
    let active = true;
    async function load() {
      if (mutationPending.current) return;
      const requestId = ++loadVersion.current;
      const version = requestVersion.current;
      try {
        let raw: string | null = null;
        let imported: PriceAlert[] | undefined;
        try {
          raw = localStorage.getItem(legacyStorageKey);
          if (raw !== null) {
            const parsed = priceAlertList.max(100).safeParse(JSON.parse(raw));
            if (parsed.success) imported = parsed.data;
          }
        } catch {
          raw = null;
        }
        let next: PriceAlert[];
        let importFailed = false;
        if (raw !== null && imported) {
          try {
            next = await requestAlerts('POST', 'import', imported);
            try {
              if (localStorage.getItem(legacyStorageKey) === raw)
                localStorage.removeItem(legacyStorageKey);
            } catch {
              // A failed local cleanup is safe to retry.
            }
          } catch {
            importFailed = true;
            next = await requestAlerts();
          }
        } else {
          next = await requestAlerts();
        }
        if (active && requestId === loadVersion.current && version === requestVersion.current) {
          setAlerts(next);
          setError(importFailed ? 'Chưa lưu được cảnh báo cũ. Dữ liệu vẫn ở trình duyệt này.' : '');
        }
      } catch (error) {
        if (active && requestId === loadVersion.current && version === requestVersion.current)
          setError((error as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [demo]);

  useEffect(() => {
    if (demo) return;
    let active = true;
    async function pollSync() {
      try {
        const status = await requestAlertSync();
        if (active) setSyncStatus(status);
      } catch {
        if (active)
          setSyncStatus({ status: 'delayed', lastCheckedAt: null, cursorAt: null, gap: null });
      }
    }
    void pollSync();
    const timer = setInterval(() => void pollSync(), 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [demo]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const direction = form.get('direction') === 'below' ? 'below' : 'above';
    const target = Number(form.get('target'));
    if (!Number.isFinite(target) || target <= 0) {
      setError('Nhập ngưỡng giá lớn hơn 0.');
      return;
    }
    requestVersion.current++;
    mutationPending.current = true;
    setPending(true);
    try {
      if (demo) {
        const id = crypto.randomUUID();
        setWallet((state) => ({
          ...state,
          alerts: [{ id, direction, target, createdAt: state.market.time }, ...state.alerts],
        }));
      } else setAlerts(await requestAlerts('POST', undefined, { direction, target }));
      setError('');
      setFilter('all');
      element.reset();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      mutationPending.current = false;
      setPending(false);
    }
  }
  async function remove(id: string) {
    requestVersion.current++;
    mutationPending.current = true;
    setPending(true);
    try {
      if (demo)
        setWallet((state) => ({
          ...state,
          alerts: state.alerts.filter((alert) => alert.id !== id),
        }));
      else setAlerts(await requestAlerts('DELETE', id));
      setError('');
    } catch (error) {
      setError((error as Error).message);
    } finally {
      mutationPending.current = false;
      setPending(false);
    }
  }
  const hitCount = alerts.filter((alert) => alert.hit).length;
  const visible = alerts.filter(
    (alert) => filter === 'all' || (filter === 'hit' ? !!alert.hit : !alert.hit),
  );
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
            <button className="btn btn-primary" type="submit" disabled={pending || loading}>
              Lưu cảnh báo
            </button>
          </form>
          <p>
            {demo
              ? 'Cảnh báo demo dùng giá Spot mô phỏng và đặt lại khi tải lại trang.'
              : 'Cảnh báo lưu trên máy chủ, theo phiên trình duyệt. Trạng thái theo dõi cập nhật khi dịch vụ giá hoạt động.'}
          </p>
          {demo && (
            <div className={styles.sample}>
              <p>Giá Spot mô phỏng: {formatPrice.format(wallet.market.trades[0]!.price)} DBUSDC</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setWallet((state) => ({ ...state, paused: !state.paused }))}
              >
                {wallet.paused ? 'Tiếp tục mô phỏng' : 'Tạm dừng mô phỏng'}
              </button>
              {wallet.paused && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setWallet(stepDemoTrading)}
                >
                  Tiến một nhịp thị trường
                </button>
              )}
              <p>
                Giá khớp mẫu:{' '}
                {lastPrice === undefined ? 'Chưa có' : formatPrice.format(lastPrice) + ' DBUSDC'}
              </p>
              {[1.5, 2.5, 3.5].map((price, index) => (
                <button
                  key={price}
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setLastPrice(price);
                    setWallet((state) => ({
                      ...state,
                      alerts: checkPriceAlerts(state.alerts, [
                        {
                          id: 'demo-' + index,
                          time: state.market.time,
                          price,
                          size: 1,
                          side: 'buy',
                        },
                      ]),
                    }));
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
          {!demo && alerts.some((alert) => !alert.hit) && syncStatus && (
            <p className={styles.syncStatus} role="status" aria-live="polite">
              {syncStatus.status === 'gap' && syncStatus.gap
                ? `Đang đọc bù giao dịch từ ${new Date(syncStatus.gap.from).toLocaleString('vi-VN')} đến ${new Date(syncStatus.gap.to).toLocaleString('vi-VN')}; cảnh báo có thể cập nhật chậm.`
                : syncStatus.status === 'delayed'
                  ? syncStatus.lastCheckedAt
                    ? `Đọc giao dịch đang chậm. Lần kiểm tra thành công gần nhất: ${new Date(syncStatus.lastCheckedAt).toLocaleString('vi-VN')}.`
                    : 'Chưa có lần kiểm tra giao dịch thành công; trạng thái cảnh báo đang chậm.'
                  : syncStatus.status === 'current'
                    ? `Lần kiểm tra giao dịch thành công: ${syncStatus.lastCheckedAt ? new Date(syncStatus.lastCheckedAt).toLocaleString('vi-VN') : 'chưa rõ thời điểm'}.`
                    : 'Đang chờ lần kiểm tra giao dịch đầu tiên.'}
            </p>
          )}
          {loading ? (
            <p role="status">Đang tải cảnh báo…</p>
          ) : visible.length ? (
            <ul className={styles.list}>
              {visible.map((alert) => (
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
                    disabled={pending}
                    aria-label={`Xóa cảnh báo SUI ${alert.direction === 'above' ? 'từ' : 'tối đa'} ${formatPrice.format(alert.target)} DBUSDC`}
                    onClick={() => void remove(alert.id)}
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
