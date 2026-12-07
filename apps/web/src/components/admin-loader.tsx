'use client';

import dynamic from 'next/dynamic';

const Admin = dynamic(() => import('./admin-console').then(({ AdminConsole }) => AdminConsole), {
  ssr: false,
  loading: () => <p role="status">Đang tải trang quản trị…</p>,
});

export function AdminLoader() {
  return <Admin />;
}
