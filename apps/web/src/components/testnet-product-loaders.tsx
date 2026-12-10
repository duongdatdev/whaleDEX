'use client';

import dynamic from 'next/dynamic';

function LoadingProduct() {
  return <p role="status">Đang tải dữ liệu Sui Testnet…</p>;
}

export const SubaccountsLoader = dynamic(
  () => import('./subaccounts-panel').then((module) => module.SubaccountsPanel),
  { ssr: false, loading: LoadingProduct },
);
