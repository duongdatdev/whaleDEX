import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { registerActivityLeaderboard } from './activity-leaderboard.js';

it('ranks only manager IDs observed in bounded indexed Testnet fills for the selected period', async () => {
  const now = Date.UTC(2026, 11, 9);
  const maker = '0x' + '1'.repeat(64);
  const taker = '0x' + '2'.repeat(64);
  const read = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify([
        {
          event_digest: 'event-one',
          timestamp: now - 60_000,
          base_volume: 2.5,
          maker_balance_manager_id: maker,
          taker_balance_manager_id: taker,
        },
        {
          event_digest: 'event-two',
          timestamp: now - 120_000,
          base_volume: 1.25,
          maker_balance_manager_id: maker,
          taker_balance_manager_id: taker,
        },
      ]),
    ),
  );
  const app = Fastify();
  registerActivityLeaderboard(app, { read, now: () => now });
  try {
    const response = await app.inject('/v1/activity-leaderboard?period=7');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      period: '7',
      source: 'deepbook-indexer',
      observedFillLimit: 100,
      mayBeTruncated: false,
      rows: [
        { rank: 1, managerId: maker, baseVolume: 3.75, fills: 2 },
        { rank: 2, managerId: taker, baseVolume: 3.75, fills: 2 },
      ],
    });
    expect(String(read.mock.calls[0]?.[0])).toContain('limit=100');
    expect(String(read.mock.calls[0]?.[0])).toContain(
      `start_time=${Math.floor((now - 7 * 86400000) / 1000)}`,
    );
  } finally {
    await app.close();
  }
});

it('returns unavailable instead of ranking when the DeepBook indexer fails', async () => {
  const app = Fastify();
  registerActivityLeaderboard(app, {
    read: vi.fn<typeof fetch>().mockResolvedValue(new Response('unavailable', { status: 503 })),
  });
  try {
    const response = await app.inject('/v1/activity-leaderboard?period=30');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: 'ACTIVITY_SOURCE_UNAVAILABLE' });
  } finally {
    await app.close();
  }
});
