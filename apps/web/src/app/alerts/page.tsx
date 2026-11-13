import type { Metadata } from 'next';
import Link from 'next/link';
import { PriceAlerts } from '../../components/price-alerts';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export const metadata: Metadata = { title: 'Cảnh báo giá · WhaleDEX' };

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const demo = (await searchParams).mode === 'demo';
  return (
    <SiteLayout active="alerts" demo={demo}>
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Cảnh báo giá"
          description={
            demo
              ? 'Tạo cảnh báo và dùng giá khớp mẫu để thử chạm ngưỡng.'
              : 'Theo dõi ngưỡng giá SUI/DBUSDC dựa trên giao dịch đã khớp trên DeepBook Testnet.'
          }
        />
        <nav className="section-nav" aria-label="Nguồn giá cảnh báo">
          <Link href="/alerts" aria-current={!demo ? 'page' : undefined}>
            Sui Testnet
          </Link>
          <Link href="/alerts?mode=demo" aria-current={demo ? 'page' : undefined}>
            Demo giả lập
          </Link>
        </nav>
        <PriceAlerts key={String(demo)} demo={demo} />
      </main>
    </SiteLayout>
  );
}
