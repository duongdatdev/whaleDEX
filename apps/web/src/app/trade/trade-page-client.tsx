'use client';

import { useState } from 'react';
import { WalletLoader } from '../../components/wallet-loader';
import { SiteLayout } from '../../components/site-layout';
import type { MarketId } from '../../lib/deepbook';
import styles from './trade-terminal.module.css';

export function TradePageClient({ initialMarketId }: { initialMarketId: MarketId }) {
  const [marketId, setMarketId] = useState(initialMarketId);
  function changeMarket(next: MarketId) {
    setMarketId(next);
    const url = new URL(window.location.href);
    if (next === 'SUI_DBUSDC') url.searchParams.delete('market');
    else url.searchParams.set('market', next);
    window.history.replaceState(null, '', url);
  }

  return (
    <SiteLayout active="trade" bleed>
      <main id="main-content" className={`app-page trade-page ${styles.terminal}`}>
        <div className={styles.layout}>
          <nav className="spot-jumps" aria-label="Các vùng bàn Spot">
            <a href="#account-heading">Đặt lệnh</a>
            <a href="#markets">Sổ lệnh &amp; khớp</a>
            <a href="#depth">Biểu đồ</a>
            <a href="#open-orders">Giao dịch của tôi</a>
          </nav>
          <div className="trading-workspace terminal-workspace">
            <WalletLoader
              key={marketId}
              view="terminal"
              marketId={marketId}
              onMarketChange={changeMarket}
            />
          </div>
        </div>
      </main>
    </SiteLayout>
  );
}
