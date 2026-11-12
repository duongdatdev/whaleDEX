import Link from 'next/link';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { WalletLoader } from '../../components/wallet-loader';
import { SwapDemo } from '../../components/swap-demo';
import styles from './swap.module.css';

export default async function SwapPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const demo = (await searchParams).mode === 'demo';
  return (
    <SiteLayout active="swap" demo={demo}>
      <main id="main-content" className={`container app-page swap-page ${styles.page}`}>
        <PageHeading title="Swap" description="Đổi SUI và DBUSDC trực tiếp từ ví Sui Testnet." />
        <nav className="section-nav" aria-label="Khu vực giao dịch">
          <Link href="/swap" aria-current={!demo ? 'page' : undefined}>
            Sui Testnet
          </Link>
          <Link href="/swap?mode=demo" aria-current={demo ? 'page' : undefined}>
            Demo giả lập
          </Link>
        </nav>
        <div className="trading-workspace">
          {demo ? <SwapDemo /> : <WalletLoader view="trade" />}
        </div>
        <p className="swap-funding">
          <Link href="/help#get-testnet-tokens">Cách nhận SUI, DBUSDC và DEEP Testnet →</Link>
        </p>
      </main>
    </SiteLayout>
  );
}
