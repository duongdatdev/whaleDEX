import Link from 'next/link';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { WalletLoader } from '../../components/wallet-loader';

export default function OrdersPage() {
  return (
    <SiteLayout active="trade">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Giao dịch nâng cao"
          description="Đặt lệnh Limit hoặc Post-only và theo dõi lệnh mở trên Sui Testnet."
        />
        <nav className="section-nav" aria-label="Khu vực giao dịch">
          <Link href="/trade">Đổi token</Link>
          <Link href="/orders" aria-current="page">
            Limit / Post-only
          </Link>
          <Link href="/markets">Thị trường</Link>
        </nav>
        <div className="trading-workspace">
          <WalletLoader view="orders" />
        </div>
      </main>
    </SiteLayout>
  );
}
