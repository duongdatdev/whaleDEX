import Link from 'next/link';
import { SiteLayout } from '../../../../components/site-layout';
import { PredictLoader } from '../../../../components/testnet-product-loaders';
import { parsePredictMarketRoute } from '../../../../lib/predict-market-route';

export default async function PredictMarketPage({
  params,
  searchParams,
}: {
  params: Promise<{ marketId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ marketId }, query] = await Promise.all([params, searchParams]);
  const detail = parsePredictMarketRoute(marketId, query);

  return (
    <SiteLayout active="outcomes">
      <main id="main-content" className="container app-page">
        {detail ? (
          <PredictLoader key={`${detail.marketId}:${detail.strike}`} detail={detail} />
        ) : (
          <section aria-labelledby="market-unavailable-title">
            <h1 id="market-unavailable-title">Không thể mở thị trường</h1>
            <p>Liên kết thiếu mã thị trường, tài sản, kỳ hạn hoặc mốc giá hợp lệ.</p>
            <Link href="/outcomes?view=crypto">Về danh mục Crypto</Link>
          </section>
        )}
      </main>
    </SiteLayout>
  );
}
