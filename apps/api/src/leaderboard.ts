import type { FastifyInstance } from 'fastify';
import { leaderboardPeriodSchema, leaderboardResponseSchema } from '@whaledex/shared';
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
    const period = leaderboardPeriodSchema.safeParse(request.query.period ?? '30');
    if (!period.success) return reply.code(400).send({ error: 'INVALID_PERIOD' });
    const rows = demoLeaderboard(period.data);
    return leaderboardResponseSchema.parse({
      mode: 'demo',
      source: 'seeded',
      unit: 'DBUSDC',
      period: period.data,
      rows,
      total: rows.length,
      nextCursor: null,
    });
  });
}
