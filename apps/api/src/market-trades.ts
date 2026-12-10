import {
  marketIdSchema,
  marketTradesResponseSchema,
  parseSpotTrades,
  type MarketId,
} from '@whaledex/shared';
import { z } from 'zod';
import { createBoundedFetch } from './read-controls.js';
const optionsSchema = z
  .object({
    market: marketIdSchema.default('SUI_DBUSDC'),
    limit: z.number().int().min(1).max(100).default(15),
    since: z.number().int().nonnegative().optional(),
  })
  .strict();
export function createMarketTradesReader(read: typeof fetch = fetch, now: () => number = Date.now) {
  const fetchData = createBoundedFetch(read);
  return async (options: { market?: MarketId; limit?: number; since?: number } = {}) => {
    const query = optionsSchema.parse(options);
    const fetchedAt = now();
    if (query.since !== undefined && query.since > fetchedAt)
      throw new Error('INVALID_TRADE_RANGE');
    const base = {
      network: 'testnet' as const,
      market: query.market,
      source: 'deepbook-indexer' as const,
      fetchedAt,
    };
    try {
      const url = new URL(`https://deepbook-indexer.testnet.mystenlabs.com/trades/${query.market}`);
      url.searchParams.set('limit', String(query.limit));
      url.searchParams.set(
        'start_time',
        String(
          query.since === undefined
            ? Math.max(0, Math.floor(fetchedAt / 300000) * 300 - 365 * 86400)
            : Math.floor(query.since / 1000),
        ),
      );
      const response = await fetchData(url);
      if (!response.ok) throw new Error();
      const data = parseSpotTrades(await response.json())
        .filter((trade) => trade.time >= (query.since ?? 0))
        .slice(0, query.limit);
      if (data.some((trade) => trade.time > fetchedAt)) throw new Error();
      const sourceUpdatedAt = data[0]?.time ?? null;
      return marketTradesResponseSchema.parse({
        ...base,
        sourceUpdatedAt,
        status:
          sourceUpdatedAt !== null && fetchedAt - sourceUpdatedAt < 60000 ? 'live' : 'stale',
        data,
      });
    } catch {
      return marketTradesResponseSchema.parse({
        ...base,
        sourceUpdatedAt: null,
        status: 'unavailable',
        data: null,
      });
    }
  };
}
