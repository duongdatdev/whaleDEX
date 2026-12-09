'use client';

import { useState } from 'react';
import { WalletLoader } from '../../components/wallet-loader';
import type { MarketId } from '../../lib/deepbook';

export function SwapPageClient({ initialMarketId }: { initialMarketId: MarketId }) {
  const [marketId, setMarketId] = useState(initialMarketId);

  function changeMarket(next: MarketId) {
    setMarketId(next);
    const url = new URL(window.location.href);
    if (next === 'SUI_DBUSDC') url.searchParams.delete('market');
    else url.searchParams.set('market', next);
    window.history.replaceState(null, '', url);
  }

  return <WalletLoader view="trade" marketId={marketId} onMarketChange={changeMarket} />;
}
