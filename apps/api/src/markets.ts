import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createReferenceReader } from './market-reference.js';
import { createMarketTradesReader } from './market-trades.js';
import { createBoundedFetch } from './read-controls.js';
import { createMarketReader, type MarketReader } from './market-reader.js';
import {
  parseSpotCandles,
  parseSpotTrades,
  spotIntervals,
  intervalSeconds,
  type SpotInterval,
  marketCandlesResponseSchema,
  marketTradesResponseSchema,
  marketCatalogResponseSchema,
  marketBookResponseSchema,
  marketIdSchema,
  marketAssetSymbols,
  type MarketId,
} from '@whaledex/shared';

export const INDEXER = 'https://deepbook-indexer.testnet.mystenlabs.com';
const MARKET_IDS = Object.keys(marketAssetSymbols) as MarketId[];
const candleQuery = z
  .object({
    interval: z.enum(spotIntervals).default('1m'),
    start: z.coerce.number().int().nonnegative().optional(),
    end: z.coerce.number().int().nonnegative().optional(),
    limit: z.coerce.number().int().min(1).max(120).default(120),
  })
  .strict()
  .refine(
    (query) => query.start === undefined || query.end === undefined || query.start < query.end,
  );
const tradeQuery = z
  .object({
    interval: z.enum(spotIntervals).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(15),
    since: z.coerce.number().int().nonnegative().optional(),
  })
  .strict();
export type MarketDependencies = {
  fetch?: typeof fetch;
  now?: () => number;
  reader?: MarketReader;
  grpcUrl?: string;
  timeoutMs?: number;
};

export function registerMarketRoutes(app: FastifyInstance, dependencies: MarketDependencies = {}) {
  const upstreamFetch = dependencies.fetch ?? fetch;
  const read = createBoundedFetch(upstreamFetch);
  const now = dependencies.now ?? Date.now;
  const reader = dependencies.reader ?? createMarketReader(dependencies);
  const reference = createReferenceReader(read, now);
  const trades = createMarketTradesReader(upstreamFetch, now);
  // Quiet markets can stay stale for hours. Limit repeat warnings per validated series.
  const warnings = new Map<string, { status: string; at: number }>();
  function observe<T extends { status: string; sourceUpdatedAt: number | null; fetchedAt: number }>(
    market: MarketId,
    resource: string,
    result: T,
  ): T {
    const key = market + ':' + resource;
    const previous = warnings.get(key);
    const fields = { event: 'market_source', market, resource, status: result.status };
    if (result.status === 'live') {
      if (warnings.delete(key)) app.log.info(fields);
    } else if (previous?.status !== result.status || result.fetchedAt - previous.at >= 60000) {
      warnings.set(key, { status: result.status, at: result.fetchedAt });
      app.log.warn({ ...fields, sourceUpdatedAt: result.sourceUpdatedAt });
    }
    return result;
  }
  app.get<{ Params: { market: string } }>(
    '/v1/markets/:market/reference',
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const market = marketIdSchema.safeParse(request.params.market);
      if (!market.success) return reply.code(404).send({ error: 'UNKNOWN_MARKET' });
      const result = observe(market.data, 'reference', await reference(market.data));
      return reply.code(result.status === 'unavailable' ? 503 : 200).send(result);
    },
  );
  app.get<{ Params: { market: string } }>('/v1/markets/:market/book', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const market = marketIdSchema.safeParse(request.params.market);
    if (!market.success) return reply.code(404).send({ error: 'UNKNOWN_MARKET' });
    const fetchedAt = now();
    try {
      const { book, checkpoint, sourceUpdatedAt } = await reader.book(market.data);
      const levels = (prices: number[], quantities: number[]) => {
        if (prices.length !== quantities.length) throw new Error('INVALID_BOOK');
        return prices.map((price, index) => [price, quantities[index]]);
      };
      return observe(
        market.data,
        'book',
        marketBookResponseSchema.parse({
          network: 'testnet',
          market: market.data,
          source: 'deepbook-rpc',
          fetchedAt,
          sourceUpdatedAt,
          status:
            sourceUpdatedAt !== null &&
            sourceUpdatedAt <= fetchedAt &&
            fetchedAt - sourceUpdatedAt < 30_000
              ? 'live'
              : 'stale',
          data: {
            bids: levels(book.bid_prices, book.bid_quantities),
            asks: levels(book.ask_prices, book.ask_quantities),
            checkpoint,
            checkpointScope: 'observed-before-book',
          },
        }),
      );
    } catch {
      return reply.code(503).send(
        observe(market.data, 'book', {
          network: 'testnet',
          market: market.data,
          source: 'deepbook-rpc',
          fetchedAt,
          sourceUpdatedAt: null,
          status: 'unavailable',
          data: null,
        }),
      );
    }
  });
  app.get('/v1/markets', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const fetchedAt = now();
    try {
      return marketCatalogResponseSchema.parse({
        network: 'testnet',
        status: 'verified',
        fetchedAt,
        markets: await Promise.all(MARKET_IDS.map((id) => reader.catalog(id))),
      });
    } catch {
      return reply
        .code(503)
        .send({ network: 'testnet', status: 'unavailable', fetchedAt, markets: [] });
    }
  });
  for (const resource of ['candles', 'trades'] as const) {
    app.get<{ Params: { market: string }; Querystring: { interval?: string } }>(
      `/v1/markets/:market/${resource}`,
      async (request, reply) => {
        reply.header('Cache-Control', 'no-store');
        const market = marketIdSchema.safeParse(request.params.market);
        if (!market.success) return reply.code(404).send({ error: 'UNKNOWN_MARKET' });
        const interval = request.query.interval ?? '1m';
        if (!spotIntervals.includes(interval as (typeof spotIntervals)[number]))
          return reply.code(400).send({ error: 'INVALID_INTERVAL' });
        const fetchedAt = now();
        const query = resource === 'candles' ? candleQuery.safeParse(request.query) : null;
        if (query && !query.success) return reply.code(400).send({ error: 'INVALID_CANDLE_QUERY' });
        const bounds = query?.success ? query.data : null;
        const tradesQuery = resource === 'trades' ? tradeQuery.safeParse(request.query) : null;
        if (tradesQuery && !tradesQuery.success)
          return reply.code(400).send({ error: 'INVALID_TRADE_QUERY' });
        const tradeBounds = tradesQuery?.success ? tradesQuery.data : null;
        if (tradeBounds?.since !== undefined && tradeBounds.since > fetchedAt)
          return reply.code(400).send({ error: 'INVALID_TRADE_RANGE' });
        if (resource === 'trades') {
          const result = observe(
            market.data,
            'trades',
            await trades({
              market: market.data,
              limit: tradeBounds?.limit,
              since: tradeBounds?.since,
            }),
          );
          return reply.code(result.status === 'unavailable' ? 503 : 200).send(result);
        }
        if (
          bounds &&
          ((bounds.end ?? fetchedAt / 1000) > fetchedAt / 1000 ||
            (bounds.start ?? 0) > fetchedAt / 1000 ||
            (bounds.start !== undefined &&
              (bounds.end ?? fetchedAt / 1000) - bounds.start > 366 * 86400))
        )
          return reply.code(400).send({ error: 'INVALID_CANDLE_RANGE' });
        try {
          const start =
            bounds?.start ??
            (tradeBounds?.since !== undefined
              ? Math.floor(tradeBounds.since / 1000)
              : Math.max(0, Math.floor(fetchedAt / 300_000) * 300 - 365 * 86_400));
          const url = new URL(
            `/${resource === 'candles' ? 'ohclv' : 'trades'}/${market.data}`,
            INDEXER,
          );
          if (resource === 'candles') url.searchParams.set('interval', interval);
          url.searchParams.set('start_time', String(start));
          url.searchParams.set('limit', String(bounds?.limit ?? tradeBounds?.limit ?? 15));
          if (bounds?.end !== undefined) url.searchParams.set('end_time', String(bounds.end));
          const response = await read(url, { signal: AbortSignal.timeout(4000) });
          if (!response.ok) throw new Error('UPSTREAM_UNAVAILABLE');
          const value: unknown = await response.json();
          const data =
            resource === 'candles'
              ? parseSpotCandles(value).slice(-(bounds?.limit ?? 120))
              : parseSpotTrades(value)
                  .filter((trade) => trade.time >= (tradeBounds?.since ?? 0))
                  .slice(0, tradeBounds?.limit ?? 15);
          if (data.some((item) => item.time > fetchedAt)) throw new Error('FUTURE_MARKET_DATA');
          const sourceUpdatedAt = data.length ? Math.max(...data.map((item) => item.time)) : null;
          return observe(
            market.data,
            'candles:' + interval,
            (resource === 'candles'
              ? marketCandlesResponseSchema
              : marketTradesResponseSchema
            ).parse({
              network: 'testnet',
              market: market.data,
              source: 'deepbook-indexer',
              fetchedAt,
              sourceUpdatedAt,
              status:
                sourceUpdatedAt !== null &&
                sourceUpdatedAt <= fetchedAt &&
                fetchedAt - sourceUpdatedAt <
                  (resource === 'candles'
                    ? intervalSeconds[interval as SpotInterval] * 1000 + 60_000
                    : 60_000)
                  ? 'live'
                  : 'stale',
              data,
            }),
          );
        } catch {
          return reply.code(503).send(
            observe(market.data, 'candles:' + interval, {
              network: 'testnet',
              market: market.data,
              source: 'deepbook-indexer',
              fetchedAt,
              sourceUpdatedAt: null,
              status: 'unavailable',
              data: null,
            }),
          );
        }
      },
    );
  }
}
