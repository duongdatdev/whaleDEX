'use client';

import dynamic from 'next/dynamic';
import type { TradeDeskView } from './trade-desk';
import type { MarketId } from '../lib/deepbook';

export type WalletAppView = TradeDeskView | 'assets';

const WalletApp = dynamic(() => import('./wallet-app'), {
  ssr: false,
  loading: () => <p role="status">Đang tải ví…</p>,
});

export function WalletLoader({
  view,
  marketId,
  onMarketChange,
}: {
  view: WalletAppView;
  marketId?: MarketId;
  onMarketChange?: (marketId: MarketId) => void;
}) {
  return <WalletApp view={view} marketId={marketId} onMarketChange={onMarketChange} />;
}
