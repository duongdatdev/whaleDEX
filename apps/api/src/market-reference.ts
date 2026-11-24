import {
  marketReferenceResponseSchema,
  parseSpotTrades,
  type MarketReferenceResponse,
} from '@whaledex/shared';

export function createReferenceReader(
  read: typeof fetch = fetch,
  now: () => number = Date.now,
): () => Promise<MarketReferenceResponse> {
  return async () => {
    const fetchedAt = now();
    try {
      const url = new URL('https://deepbook-indexer.testnet.mystenlabs.com/trades/SUI_DBUSDC');
      url.searchParams.set('limit', '1');
      url.searchParams.set('start_time', String(Math.max(0, Math.floor(fetchedAt / 1000) - 86400)));
      const response = await read(url, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error('REFERENCE_UNAVAILABLE');
      const trade = parseSpotTrades(await response.json())[0];
      const live =
        trade !== undefined && trade.time <= fetchedAt && fetchedAt - trade.time < 60_000;
      return marketReferenceResponseSchema.parse({
        network: 'testnet',
        market: 'SUI_DBUSDC',
        source: 'deepbook-indexer',
        fetchedAt,
        sourceUpdatedAt: trade?.time ?? null,
        status: live ? 'live' : 'stale',
        data: {
          quoteSymbol: 'DBUSDC',
          prices: { SUI: live ? trade.price : null, DBUSDC: 1, DEEP: null },
          basis: 'last-trade',
          tradeId: trade?.id ?? null,
        },
      });
    } catch {
      return {
        network: 'testnet',
        market: 'SUI_DBUSDC',
        source: 'deepbook-indexer',
        fetchedAt,
        sourceUpdatedAt: null,
        status: 'unavailable',
        data: null,
      };
    }
  };
}
