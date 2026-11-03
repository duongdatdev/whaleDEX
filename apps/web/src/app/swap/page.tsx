import Link from 'next/link';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { WalletLoader } from '../../components/wallet-loader';
export default function SwapPage() {
  return (
    <SiteLayout active="swap">
      <main id="main-content" className="container app-page swap-page">
        <PageHeading title="Swap" description="Đổi SUI và DBUSDC trực tiếp từ ví Sui Testnet." />
        <nav className="section-nav" aria-label="Khu vực giao dịch">
          <Link href="/trade">Spot</Link>
          <Link href="/swap" aria-current="page">
            Swap
          </Link>
        </nav>
        <div className="trading-workspace">
          <WalletLoader view="trade" />
        </div>
        <p className="swap-funding">
          <Link href="/help#get-testnet-tokens">Cách nhận SUI, DBUSDC và DEEP Testnet →</Link>
        </p>
      </main>
    </SiteLayout>
  );
}
