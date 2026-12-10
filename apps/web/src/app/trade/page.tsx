import { MARKETS, type MarketId } from '../../lib/deepbook';
import { TradePageClient } from './trade-page-client';

export default async function TradePage({
  searchParams,
}: {
  searchParams: Promise<{ market?: string | string[] }>;
}) {
  const marketParam = (await searchParams).market;
  const requestedMarket = Array.isArray(marketParam) ? marketParam[0] : marketParam;
  const marketId =
    requestedMarket && Object.hasOwn(MARKETS, requestedMarket)
      ? (requestedMarket as MarketId)
      : 'SUI_DBUSDC';

  return <TradePageClient initialMarketId={marketId} />;
}
