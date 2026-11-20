import {
  marketReferenceResponseSchema,
  marketIdSchema,
  parseSpotTrades,
  type MarketReferenceResponse,
} from '@whaledex/shared';

export function createReferenceReader(
  read: typeof fetch = fetch,
  now: () => number = Date.now,
): (market?: 'SUI_DBUSDC' | 'DEEP_SUI') => Promise<MarketReferenceResponse> {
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
          quoteSymbol: market === 'SUI_DBUSDC' ? 'DBUSDC' : 'SUI',
          prices:
            market === 'SUI_DBUSDC'
              ? { SUI: live ? (trade?.price ?? null) : null, DBUSDC: 1, DEEP: null }
              : { SUI: 1, DBUSDC: null, DEEP: live ? (trade?.price ?? null) : null },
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
