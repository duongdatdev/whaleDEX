'use client';

import dynamic from 'next/dynamic';

const WalletControl = dynamic(
  () => import('./wallet-control').then((module) => module.WalletControl),
  {
    ssr: false,
    loading: () => (
      <button className="btn btn-header" type="button" disabled>
        Kết nối ví
      </button>
    ),
  },
);

export function WalletControlLoader() {
  return <WalletControl />;
}
