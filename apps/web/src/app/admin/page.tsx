import type { Metadata } from 'next';
import { AdminLoader } from '../../components/admin-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export const metadata: Metadata = {
  title: 'Quản trị Testnet · WhaleDEX',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <SiteLayout active="admin">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Quản trị Testnet"
          description="Quản lý thông báo và xem nhật ký thao tác."
        />
        <AdminLoader />
      </main>
    </SiteLayout>
  );
}
