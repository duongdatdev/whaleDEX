import { activityLeaderboardSchema, walletActivityPeriodSchema } from '@whaledex/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createBoundedFetch } from './read-controls.js';

const indexer = 'https://deepbook-indexer.testnet.mystenlabs.com';
const observedFillLimit = 100;
const rawFillSchema = z.object({
  event_digest: z.string().min(1),
  timestamp: z.number().int().positive(),
  base_volume: z.number().finite().positive(),
  maker_balance_manager_id: z.string().regex(/^0x[a-f0-9]{64}$/),
  taker_balance_manager_id: z.string().regex(/^0x[a-f0-9]{64}$/),
});
const querySchema = z.object({ period: walletActivityPeriodSchema.default('30') }).strict();

export function createActivityLeaderboardReader(
  read: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  const fetchData = createBoundedFetch(read);
  return async (period: '7' | '30') => {
    const updatedAt = now();
    const since = updatedAt - Number(period) * 24 * 60 * 60 * 1000;
    const url = new URL('/trades/SUI_DBUSDC', indexer);
    url.searchParams.set('limit', String(observedFillLimit));
    url.searchParams.set('start_time', String(Math.floor(since / 1000)));
    const response = await fetchData(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('DeepBook activity unavailable');
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error('Invalid DeepBook activity');
    const fills = payload.map((row) => rawFillSchema.parse(row));
    const seen = new Map<string, (typeof fills)[number]>();
    for (const fill of fills) {
      const time = fill.timestamp < 1_000_000_000_000 ? fill.timestamp * 1000 : fill.timestamp;
      if (time < since || time > updatedAt) continue;
      seen.set(fill.event_digest, fill);
    }
    const volumes = new Map<string, { baseVolume: number; fills: number }>();
    for (const fill of seen.values()) {
      for (const manager of new Set([
        fill.maker_balance_manager_id,
        fill.taker_balance_manager_id,
      ])) {
        const total = volumes.get(manager) ?? { baseVolume: 0, fills: 0 };
        total.baseVolume += fill.base_volume;
        total.fills++;
        volumes.set(manager, total);
      }
    }
    const rows = [...volumes.entries()]
      .sort(([aId, a], [bId, b]) => b.baseVolume - a.baseVolume || aId.localeCompare(bId))
      .map(([managerId, value], index) => ({ managerId, ...value, rank: index + 1 }));
    const latest = [...seen.values()].reduce<number | null>((result, fill) => {
      const time = fill.timestamp < 1_000_000_000_000 ? fill.timestamp * 1000 : fill.timestamp;
      return result === null ? time : Math.max(result, time);
    }, null);
    return activityLeaderboardSchema.parse({
      mode: 'indexed-testnet-activity',
      network: 'testnet',
      market: 'SUI_DBUSDC',
      source: 'deepbook-indexer',
      period,
      observedFillLimit,
      mayBeTruncated: fills.length >= observedFillLimit,
      updatedAt,
      sourceUpdatedAt: latest,
      rows,
    });
  };
}

export function registerActivityLeaderboard(
  app: FastifyInstance,
  { read = fetch, now = Date.now }: { read?: typeof fetch; now?: () => number } = {},
) {
  const readLeaderboard = createActivityLeaderboardReader(read, now);
  app.get('/v1/activity-leaderboard', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const query = querySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'INVALID_LEADERBOARD_QUERY' });
    try {
      return await readLeaderboard(query.data.period);
    } catch {
      return reply.code(503).send({ error: 'ACTIVITY_SOURCE_UNAVAILABLE' });
    }
  });
}
