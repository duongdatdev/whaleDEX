import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import { DemoMarketChart } from '../../components/demo-market-chart';
import styles from './trade-terminal.module.css';

export default async function TradePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const demo = (await searchParams).mode === 'demo';
  return (
    <SiteLayout active="trade" demo={demo}>
      <main id="main-content" className="container app-page trade-page">
        <PageHeading
          title="SUI / DBUSDC"
          description={demo ? 'Spot · Dữ liệu minh họa' : 'Spot · DeepBookV3 · Sui Testnet'}
        />
        <nav className="section-nav" aria-label="Khu vực giao dịch">
          <Link href="/trade" aria-current={demo ? undefined : 'page'}>
            Spot
          </Link>
          <Link href="/swap">Swap</Link>
          <Link href="/trade?mode=demo" aria-current={demo ? 'page' : undefined}>
            Demo
          </Link>
        </nav>
        {demo ? (
          <DemoMarketChart />
        ) : (
          <div className={styles.layout}>
            <div className="trading-workspace terminal-workspace">
              <WalletLoader view="terminal" />
            </div>
            <section id="history" className="spot-history" aria-labelledby="history-heading">
              <h2 id="history-heading">Lịch sử lệnh và khớp lệnh</h2>
              <p>Chưa có nguồn lịch sử Testnet đã xác minh. Xem lệnh đang chờ trong bàn Spot.</p>
              <p>
                <Link href="/assets#account-heading">Quản lý tài sản giao dịch</Link>
              </p>
            </section>
          </div>
        )}
      </main>
    </SiteLayout>
  );
}
