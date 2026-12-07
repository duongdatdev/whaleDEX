'use client';

import dynamic from 'next/dynamic';

function LoadingProduct() {
  return <p role="status">Đang tải dữ liệu Sui Testnet…</p>;
}

export const StakingLoader = dynamic(
  () => import('./staking-panel').then((module) => module.StakingPanel),
  {
    ssr: false,
    loading: LoadingProduct,
  },
);
