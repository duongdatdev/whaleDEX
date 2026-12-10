'use client';

import { useState } from 'react';
import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { SiteLayout } from '../../components/site-layout';
import { MARKETS, type MarketId } from '../../lib/deepbook';
import styles from './trade-terminal.module.css';

export function TradePageClient({ initialMarketId }: { initialMarketId: MarketId }) {
  const [marketId, setMarketId] = useState(initialMarketId);
  const market = MARKETS[marketId];
  function changeMarket(next: MarketId) {
    setMarketId(next);
    const url = new URL(window.location.href);
    if (next === 'SUI_DBUSDC') url.searchParams.delete('market');
    else url.searchParams.set('market', next);
    window.history.replaceState(null, '', url);
  }

  return (
    <SiteLayout active="trade">
      <main id="main-content" className={`container app-page trade-page ${styles.terminal}`}>
        <div className="pair-header">
          <div>
            <h1>
              {market.base.symbol} <span>/</span> {market.quote.symbol}
            </h1>
            <p>Spot trên DeepBookV3</p>
          </div>
          <nav className="section-nav" aria-label="Khu vực giao dịch">
            <Link href="/trade" aria-current="page">
              Trade
            </Link>
            <Link href="/swap">Swap</Link>
          </nav>
          <span className="pair-mode">Sui Testnet</span>
        </div>
        <div className={styles.layout}>
          <nav className="spot-jumps" aria-label="Các vùng bàn Spot">
            <a href="#account-heading">Đặt lệnh</a>
            <a href="#markets">Sổ lệnh</a>
            <a href="#depth">Biểu đồ</a>
            <a href="#open-orders">Lệnh mở</a>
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
