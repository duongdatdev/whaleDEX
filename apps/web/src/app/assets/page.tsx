import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { SiteLayout } from '../../components/site-layout';
import { PortfolioOverview } from '../../components/portfolio-overview';
import styles from './portfolio.module.css';

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const demo = (await searchParams).mode === 'demo';
  return (
    <SiteLayout active="assets" demo={demo}>
      <main id="main-content" className={`container app-page ${styles.page}`}>
        <header className={styles.header}>
          <div>
            <p>Portfolio</p>
            <h1>Tài sản</h1>
          </div>
          <nav aria-label="Thao tác tài sản">
            <Link href={demo ? '/assets' : '/assets?mode=demo'}>
              {demo ? 'Xem tài khoản Testnet' : 'Xem danh mục demo'}
            </Link>
            {!demo && (
              <>
                <Link href="/swap">Swap</Link>
                <a href="#account-heading">Nạp / Rút</a>
              </>
            )}
          </nav>
        </header>
        <PortfolioOverview demo={demo} />
        {!demo && (
          <section id="balances" aria-labelledby="balances-title">
            <div className={styles.sectionTitle}>
              <h2 id="balances-title">Số dư và hoạt động</h2>
              <Link href="/help#get-testnet-tokens">Nhận token Testnet</Link>
            </div>
            <div className="trading-workspace">
              <WalletLoader view="funding" />
            </div>
          </section>
        )}
      </main>
    </SiteLayout>
  );
}
