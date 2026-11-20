import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  leaderboardPeriodSchema,
  leaderboardResponseSchema,
  leaderboardSortSchema,
} from '@whaledex/shared';
const querySchema = z
  .object({
    period: leaderboardPeriodSchema.default('30'),
    q: z.string().trim().max(80).default(''),
    sort: leaderboardSortSchema.default('pnl'),
    direction: z.enum(['asc', 'desc']).default('desc'),
    limit: z.coerce.number().int().min(1).max(20).default(10),
    cursor: z.string().max(1024).optional(),
  })
  .strict();
const cursorSchema = z
  .object({ key: z.string(), offset: z.number().int().min(1).max(12) })
  .strict();
const traders = [
  ['Trader A', 16000, 240, 1240, 82500, 260000],
  ['Trader B', 17500, 340, 980, 61000, 210000],
  ['Trader C', 12500, 150, 810, 49000, 181000],
  ['Trader D', 9100, 310, 720, 44500, 156000],
  ['Trader E', 8200, 90, 650, 52000, 129000],
  ['Trader F', 19300, -80, 590, 29000, 134000],
  ['Trader G', 7300, 175, 510, 29000, 98000],
  ['Trader H', 5400, 102, 390, 21000, 85200],
  ['Trader I', 4600, 47, 320, 19000, 71000],
  ['Trader J', 6650, 88, 275, 17500, 59400],
  ['Trader K', 3900, -25, 180, 13000, 47000],
  ['Trader L', 3150, 53, -90, 9900, 38100],
] as const;
export function demoLeaderboard(period: '7' | '30') {
  return traders
    .map(([name, equity, weekPnl, monthPnl, weekVolume, monthVolume], index) => {
      const pnl = period === '7' ? weekPnl : monthPnl;
      return {
        id: `demo-trader-${index + 1}`,
        name,
        equity,
        pnl,
        roi: (pnl / (equity - pnl)) * 100,
        volume: period === '7' ? weekVolume : monthVolume,
      };
    })
    .sort((a, b) => b.pnl - a.pnl || a.id.localeCompare(b.id))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}
export function registerLeaderboardRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { period?: string } }>('/v1/demo/leaderboard', async (request, reply) => {
    const result = querySchema.safeParse(request.query);
    if (!result.success) return reply.code(400).send({ error: 'INVALID_LEADERBOARD_QUERY' });
    const { period, q, sort, direction, limit, cursor } = result.data;
    const key = JSON.stringify([period, q.toLowerCase(), sort, direction, limit]);
    let offset = 0;
    if (cursor) {
      try {
        const value = cursorSchema.parse(
          JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
        );
        if (value.key !== key) throw new Error();
        offset = value.offset;
      } catch {
        return reply.code(400).send({ error: 'INVALID_CURSOR' });
      }
    }
    const matches = demoLeaderboard(period)
      .sort(
        (a, b) =>
          (direction === 'asc' ? a[sort] - b[sort] : b[sort] - a[sort]) || a.id.localeCompare(b.id),
      )
      .map((row, index) => ({ ...row, rank: index + 1 }))
      .filter((row) => row.name.toLowerCase().includes(q.toLowerCase()));
    if (offset > matches.length) return reply.code(400).send({ error: 'INVALID_CURSOR' });
    const rows = matches.slice(offset, offset + limit);
    return leaderboardResponseSchema.parse({
      mode: 'demo',
      source: 'seeded',
      unit: 'DBUSDC',
      period,
      rows,
      total: matches.length,
      nextCursor:
        offset + limit < matches.length
          ? Buffer.from(JSON.stringify({ key, offset: offset + limit })).toString('base64url')
          : null,
    });
  });
}
