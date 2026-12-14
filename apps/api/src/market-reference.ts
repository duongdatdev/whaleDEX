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

export type PortfolioReferencePrice = { symbol: string; price: number; asOf: number };

const portfolioMarkets = [
  'SUI_DBUSDC',
  'DEEP_DBUSDC',
  'DBUSDT_DBUSDC',
  'WAL_DBUSDC',
  'DBTC_DBUSDC',
  'DEEP_SUI',
  'WAL_SUI',
] as const satisfies readonly MarketId[];

/** Reads only recent DeepBook trades that can value supported assets in DBUSDC. */
export function createPortfolioPricesReader(
  read: typeof fetch = fetch,
  now: () => number = Date.now,
): () => Promise<PortfolioReferencePrice[]> {
  let cached: PortfolioReferencePrice[] | undefined;
  let cacheUntil = 0;
  let pending: Promise<PortfolioReferencePrice[]> | undefined;
  return async () => {
    if (cached && now() < cacheUntil) return cached.map((price) => ({ ...price }));
    if (pending) return pending;
    const requestedAt = now();
    pending = Promise.all(
      portfolioMarkets.map(async (market) => {
        try {
          const url = new URL(`https://deepbook-indexer.testnet.mystenlabs.com/trades/${market}`);
          url.searchParams.set('limit', '1');
          url.searchParams.set(
            'start_time',
            String(Math.max(0, Math.floor(requestedAt / 1000) - 86400)),
          );
          const response = await read(url, { signal: AbortSignal.timeout(4000) });
          if (!response.ok) return null;
          const trade = parseSpotTrades(await response.json()).find(
            (item) => item.time <= requestedAt,
          );
          if (!trade || requestedAt - trade.time >= 60_000) return null;
          const [base, quote] = marketAssetSymbols[market];
          return { base, quote, price: trade.price, asOf: trade.time };
        } catch {
          return null;
        }
      }),
    )
      .then((references) => {
        const prices = new Map<string, PortfolioReferencePrice>([
          ['DBUSDC', { symbol: 'DBUSDC', price: 1, asOf: requestedAt }],
        ]);
        for (const reference of references) {
          if (!reference) continue;
          if (reference.quote === 'DBUSDC') {
            prices.set(reference.base, {
              symbol: reference.base,
              price: reference.price,
              asOf: reference.asOf,
            });
          }
        }
        const sui = prices.get('SUI');
        if (sui) {
          for (const reference of references) {
            if (!reference || reference.quote !== 'SUI' || prices.has(reference.base)) continue;
            prices.set(reference.base, {
              symbol: reference.base,
              price: reference.price * sui.price,
              asOf: Math.min(reference.asOf, sui.asOf),
            });
          }
        }
        const result = [...prices.values()];
        cached = result;
        // Trade references are considered live for 60 seconds; refresh before that boundary.
        cacheUntil = now() + (result.length > 1 ? 10_000 : 2_000);
        return result.map((price) => ({ ...price }));
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}
