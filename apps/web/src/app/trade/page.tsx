import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';

export default function TradePage() {
  return (
    <SiteLayout active="trade">
      <main id="main-content" className="container app-page">
        <PageHeading
          title="Giao dịch"
          description="SUI / DBUSDC · Sổ lệnh DeepBookV3 · Sui Testnet."
        />
        <nav className="section-nav" aria-label="Khu vực giao dịch">
          <Link href="/trade" aria-current="page">
            Đổi token
          </Link>
          <Link href="/orders">Limit / Post-only</Link>
          <Link href="/markets">Thị trường</Link>
        </nav>
        <div id="wallet" className="trading-workspace terminal-workspace">
          <WalletLoader view="trade" />
        </div>
      </main>
    </SiteLayout>
  );
}
