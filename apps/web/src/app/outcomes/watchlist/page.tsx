import { PredictWatchlist } from '../../../components/predict-watchlist';
import { SiteLayout } from '../../../components/site-layout';

export default function PredictWatchlistPage() {
  return (
    <SiteLayout active="outcomes">
      <main id="main-content" className="container app-page">
        <PredictWatchlist />
      </main>
    </SiteLayout>
  );
}
