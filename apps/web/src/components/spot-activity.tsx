'use client';

import { useState, type ReactNode } from 'react';
import { SpotAccountHistoryPanel } from './spot-account-history';
import type { MarketId } from '../lib/deepbook';

const tradeViews = ['Lệnh mở', 'Lịch sử lệnh', 'Lịch sử khớp'] as const;

export function SpotActivity({
  balances,
  children,
  demo = false,
  demoHistory,
  owner,
  manager,
  version = 0,
  id = 'open-orders',
  marketId = 'SUI_DBUSDC',
  className,
}: {
  balances?: ReactNode;
  children?: ReactNode;
  demo?: boolean;
  demoHistory?: { orders: ReactNode; fills: ReactNode };
  owner?: string;
  manager?: string;
  version?: number;
  id?: string;
  marketId?: MarketId;
  className?: string;
}) {
  const tabs = balances ? (['Số dư', ...tradeViews] as const) : tradeViews;
  const [active, setActive] = useState<(typeof tabs)[number]>(tabs[0]);
  const historyOpen = active !== 'Lệnh mở' && active !== 'Số dư';
  return (
    <section
      id={id}
      className={`panel spot-open-orders ${className ?? ''}`}
      aria-label="Giao dịch của tôi"
      tabIndex={-1}
    >
      <div className="activity-switch" role="group" aria-label="Giao dịch của tôi">
        {tabs.map((view) => (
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
      {balances && <div hidden={active !== 'Số dư'}>{balances}</div>}
      <div hidden={active !== 'Lệnh mở'}>
        {children ?? (
          <p>
            {demo
              ? 'Demo này không có lệnh đang chờ.'
              : 'Kết nối ví Sui Testnet để xem lệnh của bạn.'}
          </p>
        )}
      </div>
      {historyOpen &&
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
