import Link from 'next/link';
import { WalletLoader } from '../../components/wallet-loader';
import { SiteLayout } from '../../components/site-layout';
import { DemoMarketChart } from '../../components/demo-market-chart';
import { SpotActivity } from '../../components/spot-activity';
import styles from './trade-terminal.module.css';

export default async function TradePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const demo = (await searchParams).mode === 'demo';
  return (
    <SiteLayout active="trade" demo={demo}>
      <main id="main-content" className={`container app-page trade-page ${styles.terminal}`}>
        <div className="pair-header">
          <div>
            <h1>
              SUI <span>/</span> DBUSDC
            </h1>
            <p>{demo ? 'Mô phỏng giao dịch Spot' : 'Spot trên DeepBookV3'}</p>
          </div>
          <nav className="section-nav" aria-label="Khu vực giao dịch">
            <Link href="/trade" aria-current={demo ? undefined : 'page'}>
              Trade
            </Link>
            <Link href="/swap">Swap</Link>
            <Link href="/trade?mode=demo" aria-current={demo ? 'page' : undefined}>
              Demo giả lập
            </Link>
          </nav>
          <span className="pair-mode">{demo ? 'Dữ liệu giả lập' : 'Sui Testnet'}</span>
        </div>
        {demo ? (
          <>
            <DemoMarketChart />
            <SpotActivity demo />
          </>
        ) : (
          <div className={styles.layout}>
            <nav className="spot-jumps" aria-label="Các vùng bàn Spot">
              <a href="#account-heading">Đặt lệnh</a>
              <a href="#markets">Sổ lệnh</a>
              <a href="#depth">Biểu đồ</a>
              <a href="#open-orders">Lệnh mở</a>
            </nav>
            <div className="trading-workspace terminal-workspace">
              <WalletLoader view="terminal" />
            </div>
          </div>
        )}
      </main>
    </SiteLayout>
  );
}
