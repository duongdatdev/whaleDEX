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

export const SubaccountsLoader = dynamic(
  () => import('./subaccounts-panel').then((module) => module.SubaccountsPanel),
  { ssr: false, loading: LoadingProduct },
);

export const PredictLoader = dynamic(
  () => import('./predict-live').then((module) => module.PredictLive),
  { ssr: false, loading: LoadingProduct },
);

export const EarnLoader = dynamic(() => import('./earn-live').then((module) => module.EarnLive), {
  ssr: false,
  loading: LoadingProduct,
});
