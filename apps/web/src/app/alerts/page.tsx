import type { Metadata } from 'next';
import { PriceAlerts } from '../../components/price-alerts';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export const metadata: Metadata = { title: 'Cảnh báo giá · WhaleDEX' };

export default function AlertsPage() {
  return (
    <SiteLayout active="alerts">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Cảnh báo giá"
          description="Theo dõi ngưỡng giá SUI/DBUSDC dựa trên giao dịch đã khớp trên DeepBook Testnet."
        />
        <PriceAlerts />
      </main>
    </SiteLayout>
  );
}
