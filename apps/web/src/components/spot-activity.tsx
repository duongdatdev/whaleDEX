'use client';

import { useState, type ReactNode } from 'react';
import { SpotAccountHistoryPanel } from './spot-account-history';
import type { MarketId } from '../lib/deepbook';

const views = ['Lệnh mở', 'Lịch sử lệnh', 'Lịch sử khớp'] as const;

export function SpotActivity({
  children,
  demo = false,
  demoHistory,
  owner,
  manager,
  version = 0,
  id = 'open-orders',
  marketId = 'SUI_DBUSDC',
}: {
  children?: ReactNode;
  demo?: boolean;
  demoHistory?: { orders: ReactNode; fills: ReactNode };
  owner?: string;
  manager?: string;
  version?: number;
  id?: string;
  marketId?: MarketId;
}) {
  const [active, setActive] = useState<(typeof views)[number]>('Lệnh mở');
  return (
    <section id={id} className="panel spot-open-orders" aria-label="Giao dịch của tôi">
      <div className="activity-switch" role="group" aria-label="Giao dịch của tôi">
        {views.map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={active === view}
            onClick={() => setActive(view)}
          >
            {view}
          </button>
        ))}
      </div>
      <div hidden={active !== 'Lệnh mở'}>
        {children ?? (
          <p>
            {demo
              ? 'Demo này không có lệnh đang chờ.'
              : 'Kết nối ví Sui Testnet để xem lệnh của bạn.'}
          </p>
        )}
      </div>
      {active !== 'Lệnh mở' &&
        (demoHistory ? (
          active === 'Lịch sử lệnh' ? (
            demoHistory.orders
          ) : (
            demoHistory.fills
          )
        ) : demo ? (
          <details className="order-drilldown">
            <summary>
              {active === 'Lịch sử lệnh'
                ? 'Mua Limit · SUI/DBUSDC · Khớp 4/10 SUI'
                : 'Mua SUI · 4 SUI tại 1,55 DBUSDC'}{' '}
              <span className="demo-badge">DEMO</span>
            </summary>
            <dl className="order-details">
              <div>
                <dt>Đặt</dt>
                <dd>10 SUI</dd>
              </div>
              <div>
                <dt>Đã khớp</dt>
                <dd>4 SUI</dd>
              </div>
              <div>
                <dt>Đã hủy</dt>
                <dd>6 SUI</dd>
              </div>
              <div>
                <dt>Giá trung bình</dt>
                <dd>1,55 DBUSDC</dd>
              </div>
              <div>
                <dt>Phí mẫu</dt>
                <dd>0,03 DEEP</dd>
              </div>
            </dl>
            <h3>Từng lần khớp</h3>
            <ul>
              <li>2 SUI × 1,54 DBUSDC</li>
              <li>2 SUI × 1,56 DBUSDC</li>
            </ul>
          </details>
        ) : manager && owner ? (
          <SpotAccountHistoryPanel
            key={`${manager}:${marketId}`}
            owner={owner}
            manager={manager}
            marketId={marketId}
            view={active}
            version={version}
          />
        ) : (
          <p className="data-empty">Kết nối ví và chọn BalanceManager để xem lịch sử Testnet.</p>
        ))}
    </section>
  );
}
