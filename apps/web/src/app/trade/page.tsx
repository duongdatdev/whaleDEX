import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import styles from './trade-terminal.module.css';

export default function TradePage() {
  return (
    <SiteLayout active="trade" terminal>
      <main id="main-content" className="container app-page trade-page">
        <PageHeading title="SUI / DBUSDC" description="Spot · DeepBookV3 · Sui Testnet" />
        <nav className="section-nav" aria-label="Khu vực giao dịch">
          <Link href="/trade" aria-current="page">
            Đổi token
          </Link>
          <Link href="/orders">Limit / Post-only</Link>
          <Link href="/markets">Thị trường</Link>
        </nav>
        <div className={`terminal-layout ${styles.layout}`}>
          <div className="trading-workspace terminal-workspace">
            <WalletLoader view="terminal" />
          </div>
        </div>
      </main>
    </SiteLayout>
  );
}
