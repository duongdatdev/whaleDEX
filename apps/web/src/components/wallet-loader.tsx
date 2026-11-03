'use client';

import dynamic from 'next/dynamic';
import type { TradeDeskView } from './trade-desk';

export type WalletAppView = TradeDeskView | 'assets';

const WalletApp = dynamic(() => import('./wallet-app'), {
  ssr: false,
  loading: () => <p role="status">Đang tải ví…</p>,
});

export function WalletLoader({ view }: { view: WalletAppView }) {
  return <WalletApp view={view} />;
}
