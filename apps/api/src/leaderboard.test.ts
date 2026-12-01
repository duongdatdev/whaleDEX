import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { demoLeaderboard, registerLeaderboardRoutes } from './leaderboard.js';
it('derives distinct demo 7/30 day returns without pretending to include transfers', () => {
  const week = demoLeaderboard('7');
  const month = demoLeaderboard('30');
  expect(week[0]?.name).toBe('Trader B');
  expect(month[0]?.name).toBe('Trader A');
  const negative = month.find((row) => row.name === 'Trader L')!;
  expect(negative.roi).toBeCloseTo((-90 / (3150 + 90)) * 100);
  expect(week.find((row) => row.name === 'Trader A')?.volume).toBe(82500);
});
it('validates the demo period and identifies its source', async () => {
  const app = Fastify();
  registerLeaderboardRoutes(app);
  try {
    expect((await app.inject('/v1/demo/leaderboard?period=8')).statusCode).toBe(400);
    expect((await app.inject('/v1/demo/leaderboard?period=7')).json()).toMatchObject({
      mode: 'demo',
      source: 'seeded',
      period: '7',
      unit: 'DBUSDC',
      total: 12,
    });
  } finally {
    await app.close();
  }
});

it('paginates stable sorted searches and rejects cursors reused with another filter', async () => {
  const app = Fastify();
  registerLeaderboardRoutes(app);
  try {
    const first = (await app.inject('/v1/demo/leaderboard?limit=5&sort=volume')).json();
    const next = (
      await app.inject('/v1/demo/leaderboard?limit=5&sort=volume&cursor=' + first.nextCursor)
    ).json();
    expect(new Set([...first.rows, ...next.rows].map((row: { id: string }) => row.id)).size).toBe(
      10,
    );
    expect(
      (await app.inject('/v1/demo/leaderboard?limit=5&sort=pnl&cursor=' + first.nextCursor))
        .statusCode,
    ).toBe(400);
    expect((await app.inject('/v1/demo/leaderboard?q=Trader%20A')).json().total).toBe(1);
  } finally {
    await app.close();
  }
});
