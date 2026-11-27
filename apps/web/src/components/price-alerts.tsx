'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { alertResponseSchema } from '@whaledex/shared';
import { checkPriceAlerts, type PriceAlert } from '../lib/price-alerts';
import styles from './price-alerts.module.css';
import { applicationRequest } from '../lib/application-client';

const formatPrice = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 15 });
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
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [loading, setLoading] = useState(!demo);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'monitoring' | 'hit'>('all');
  const [lastPrice, setLastPrice] = useState<number>();
  useEffect(() => {
    if (demo) return;
    let active = true;
    async function load() {
      try {
        const next = await requestAlerts();
        if (active) {
          setAlerts(next);
          setError('');
        }
      } catch (error) {
        if (active) setError((error as Error).message);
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
    setPending(true);
    try {
      if (demo)
        setAlerts((previous) => [
          { id: crypto.randomUUID(), direction, target, createdAt: Date.now() },
          ...previous,
        ]);
      else setAlerts(await requestAlerts('POST', undefined, { direction, target }));
      setError('');
      setFilter('all');
      element.reset();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function remove(id: string) {
    setPending(true);
    try {
      if (demo) setAlerts((previous) => previous.filter((alert) => alert.id !== id));
      else setAlerts(await requestAlerts('DELETE', id));
      setError('');
    } catch (error) {
      setError((error as Error).message);
    } finally {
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
              ? 'Cảnh báo demo đặt lại khi tải lại trang.'
              : 'Cảnh báo lưu trên máy chủ, theo phiên trình duyệt. Trạng thái theo dõi cập nhật khi dịch vụ giá hoạt động.'}
          </p>
          {demo && (
            <div className={styles.sample}>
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
                    setAlerts((previous) =>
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
