import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { SiteLayout } from '../../components/site-layout';
import styles from './portfolio.module.css';

export default function AssetsPage() {
  return (
    <SiteLayout active="assets">
      <main id="main-content" className={`container app-page ${styles.page}`}>
        <header className={styles.header}>
          <div>
            <h1>Tài sản</h1>
          </div>
          <nav aria-label="Thao tác tài sản">
            <Link href="/swap">Swap</Link>
            <a href="#activity">Hoạt động</a>
            <a href="#account-heading">Nạp / Rút</a>
          </nav>
        </header>
        <section id="balances" aria-labelledby="balances-title">
          <div className={styles.sectionTitle}>
            <h2 id="balances-title">Số dư và hoạt động</h2>
            <Link href="/help#get-testnet-tokens">Nhận token Testnet</Link>
          </div>
          <div className="trading-workspace">
            <WalletLoader view="funding" />
          </div>
        </section>
      </main>
    </SiteLayout>
  );
}
