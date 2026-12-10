import { SiteLayout } from '../../../components/site-layout';
import { PredictLoader } from '../../../components/testnet-product-loaders';

export default function PredictPortfolioPage() {
  return (
    <SiteLayout active="outcomes">
      <main id="main-content" className="container app-page">
        <PredictLoader view="portfolio" />
      </main>
    </SiteLayout>
  );
}
