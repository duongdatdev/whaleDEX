import {
  marketReferenceResponseSchema,
  marketIdSchema,
  parseSpotTrades,
  type MarketReferenceResponse,
  type MarketId,
  marketAssetSymbols,
} from '@whaledex/shared';

export function createReferenceReader(
  read: typeof fetch = fetch,
  now: () => number = Date.now,
): (market?: MarketId) => Promise<MarketReferenceResponse> {
  return async (requestedMarket = 'SUI_DBUSDC') => {
    const market = marketIdSchema.parse(requestedMarket);
    const fetchedAt = now();
    try {
      const url = new URL(`https://deepbook-indexer.testnet.mystenlabs.com/trades/${market}`);
      url.searchParams.set('limit', '1');
      url.searchParams.set('start_time', String(Math.max(0, Math.floor(fetchedAt / 1000) - 86400)));
      const response = await read(url, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error('REFERENCE_UNAVAILABLE');
      const trade = parseSpotTrades(await response.json()).find((item) => item.time <= fetchedAt);
      const live =
        trade !== undefined && trade.time <= fetchedAt && fetchedAt - trade.time < 60_000;
      return marketReferenceResponseSchema.parse({
        network: 'testnet',
        market,
        source: 'deepbook-indexer',
        fetchedAt,
        sourceUpdatedAt: trade?.time ?? null,
        status: live ? 'live' : 'stale',
        data: {
          baseSymbol: marketAssetSymbols[market][0],
          quoteSymbol: marketAssetSymbols[market][1],
          lastPrice: live ? (trade?.price ?? null) : null,
          prices: {
            SUI:
              marketAssetSymbols[market][0] === 'SUI'
                ? live
                  ? (trade?.price ?? null)
                  : null
                : marketAssetSymbols[market][1] === 'SUI'
                  ? 1
                  : null,
            DBUSDC: marketAssetSymbols[market][1] === 'DBUSDC' ? 1 : null,
            DEEP:
              marketAssetSymbols[market][0] === 'DEEP'
                ? live
                  ? (trade?.price ?? null)
                  : null
                : null,
          },
          basis: 'last-trade',
          tradeId: trade?.id ?? null,
        },
      });
    } catch {
      return {
        network: 'testnet',
        market,
        source: 'deepbook-indexer',
        fetchedAt,
        sourceUpdatedAt: null,
        status: 'unavailable',
        data: null,
      };
    }
  };
}
