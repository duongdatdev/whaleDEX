import type { FastifyInstance } from 'fastify';
import {
  parseSpotCandles,
  parseSpotTrades,
  spotIntervals,
  intervalSeconds,
  type SpotInterval,
  marketCandlesResponseSchema,
  marketTradesResponseSchema,
} from '@whaledex/shared';

export const INDEXER = 'https://deepbook-indexer.testnet.mystenlabs.com';
export const MARKET_ID = 'SUI_DBUSDC';
export type MarketDependencies = { fetch?: typeof fetch; now?: () => number };

export function registerMarketRoutes(app: FastifyInstance, dependencies: MarketDependencies = {}) {
  const read = dependencies.fetch ?? fetch;
  const now = dependencies.now ?? Date.now;
  for (const resource of ['candles', 'trades'] as const) {
    app.get<{ Params: { market: string }; Querystring: { interval?: string } }>(
      `/v1/markets/:market/${resource}`,
      async (request, reply) => {
        reply.header('Cache-Control', 'no-store');
        if (request.params.market !== MARKET_ID)
          return reply.code(404).send({ error: 'UNKNOWN_MARKET' });
        const interval = request.query.interval ?? '1m';
        if (!spotIntervals.includes(interval as (typeof spotIntervals)[number]))
          return reply.code(400).send({ error: 'INVALID_INTERVAL' });
        const fetchedAt = now();
        try {
          const start = Math.floor(fetchedAt / 300_000) * 300 - 365 * 86_400;
          const url = new URL(
            `/${resource === 'candles' ? 'ohclv' : 'trades'}/${MARKET_ID}`,
            INDEXER,
          );
          if (resource === 'candles') url.searchParams.set('interval', interval);
          url.searchParams.set('start_time', String(start));
          url.searchParams.set('limit', resource === 'candles' ? '120' : '15');
          const response = await read(url, { signal: AbortSignal.timeout(4000) });
          if (!response.ok) throw new Error('UPSTREAM_UNAVAILABLE');
          const value: unknown = await response.json();
          const data = resource === 'candles' ? parseSpotCandles(value) : parseSpotTrades(value);
          const sourceUpdatedAt = data.length ? Math.max(...data.map((item) => item.time)) : null;
          return (
            resource === 'candles' ? marketCandlesResponseSchema : marketTradesResponseSchema
          ).parse({
            network: 'testnet',
            market: MARKET_ID,
            source: 'deepbook-indexer',
            fetchedAt,
            sourceUpdatedAt,
            status:
              sourceUpdatedAt === null ||
              (sourceUpdatedAt <= fetchedAt &&
                fetchedAt - sourceUpdatedAt <
                  (resource === 'candles'
                    ? intervalSeconds[interval as SpotInterval] * 1000 + 60_000
                    : 60_000))
                ? 'live'
                : 'stale',
            data,
          });
        } catch {
          return reply.code(503).send({
            network: 'testnet',
            market: MARKET_ID,
            source: 'deepbook-indexer',
            fetchedAt,
            sourceUpdatedAt: null,
            status: 'unavailable',
            data: null,
          });
        }
      },
    );
  }
}
