import Link from 'next/link';
import { PageHeading, SiteLayout } from '../../components/site-layout';
import type { MarketId } from '../../lib/deepbook';
import { marketIdSchema } from '@whaledex/shared';
import { SwapPageClient } from './swap-page-client';
import styles from './swap.module.css';

export default async function SwapPage({
  searchParams,
}: {
  searchParams: Promise<{ market?: string | string[] }>;
}) {
  const marketParam = (await searchParams).market;
  const requestedMarket = Array.isArray(marketParam) ? marketParam[0] : marketParam;
  const parsedMarket = marketIdSchema.safeParse(requestedMarket);
  const marketId: MarketId = parsedMarket.success ? parsedMarket.data : 'SUI_DBUSDC';

  return (
    <SiteLayout active="swap">
      <main id="main-content" className={`container app-page ${styles.page}`}>
        <header className={styles.header}>
          <PageHeading title="Swap" description="Đổi token trực tiếp từ ví Sui Testnet." />
          <nav aria-label="Điều hướng Swap">
            <Link className="btn btn-secondary" href="/assets">
              Tài sản
            </Link>
            <Link className="btn btn-secondary" href="/trade">
              Bàn giao dịch
            </Link>
          </nav>
        </header>
        <div className={`trading-workspace ${styles.workspace}`}>
          <SwapPageClient initialMarketId={marketId} />
        </div>
      </main>
    </SiteLayout>
  );
}
