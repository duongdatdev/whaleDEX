import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export default function MarketsPage() {
  return (
    <SiteLayout active="trade">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Thị trường"
          description="Sổ lệnh và thông số pool SUI/DBUSDC từ DeepBookV3 trên Sui Testnet."
        />
        <nav className="section-nav" aria-label="Khu vực giao dịch">
          <Link href="/trade">Đổi token</Link>
          <Link href="/orders">Limit / Post-only</Link>
          <Link href="/markets" aria-current="page">
            Thị trường
          </Link>
        </nav>
        <div className="trading-workspace">
          <WalletLoader view="markets" />
        </div>
      </main>
    </SiteLayout>
  );
}
