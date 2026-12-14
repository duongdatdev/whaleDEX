import { afterEach, expect, it, vi } from 'vitest';
import {
  backendUrl,
  createFixedWindowLimiter,
  createMarketReadCache,
  marketClientKey,
} from './backend';

afterEach(() => {
  vi.unstubAllEnvs();
});

it('uses forwarded client addresses only when the trusted ingress setting is enabled', () => {
  const request = new Request('http://localhost/api/spot-market', {
    headers: { 'x-real-ip': '198.51.100.12', 'x-forwarded-for': '203.0.113.4, 10.0.0.1' },
  });
  expect(marketClientKey(request)).toBeNull();
  vi.stubEnv('MARKET_READ_TRUST_FORWARDED_IP', 'true');
  expect(marketClientKey(request)).toBe('198.51.100.12');
  expect(
    marketClientKey(new Request('http://localhost', { headers: { 'x-real-ip': 'spoof' } })),
  ).toBeNull();
});

it('limits identifiable clients independently and returns a retry window', () => {
  let now = 1000;
  const limit = createFixedWindowLimiter({ now: () => now, limit: 1 });
  expect(limit('198.51.100.1')).toMatchObject({ allowed: true });
  expect(limit('198.51.100.1')).toEqual({ allowed: false, retryAfter: 60 });
  expect(limit('198.51.100.2')).toMatchObject({ allowed: true });
  now += 60_000;
  expect(limit('198.51.100.1')).toMatchObject({ allowed: true });
});

it('coalesces concurrent market reads and caches only within its short TTL', async () => {
  let now = 0;
  let calls = 0;
  const cache = createMarketReadCache(() => now, 3000);
  const load = async () => ({ status: 'live', fetchedAt: now, call: ++calls });
  const concurrent = await Promise.all(
    Array.from({ length: 50 }, () => cache('/v1/markets/SUI_DBUSDC/trades?limit=15', load)),
  );
  expect(calls).toBe(1);
  expect(new Set(concurrent.map((entry) => entry.call))).toEqual(new Set([1]));
  now = 2999;
  expect((await cache('/v1/markets/SUI_DBUSDC/trades?limit=15', load)).fetchedAt).toBe(0);
  now = 3000;
  expect((await cache('/v1/markets/SUI_DBUSDC/trades?limit=15', load)).call).toBe(2);
});

it('models 1, 10, and 50 sessions polling every 5 or 30 seconds', async () => {
  const measurements: {
    sessions: number;
    intervalMs: number;
    requests: number;
    upstreamCalls: number;
    rateLimited: number;
    p95Ms: number;
    sourceAgeMs: number;
  }[] = [];
  for (const sessions of [1, 10, 50]) {
    for (const intervalMs of [5000, 30_000]) {
      let now = 100_000;
      let upstreamCalls = 0;
      let rateLimited = 0;
      let sourceAgeMs = 0;
      const cache = createMarketReadCache(() => now, 3000);
      const limit = createFixedWindowLimiter({ now: () => now, limit: 120 });
      const durations: number[] = [];
      const rounds = 60_000 / intervalMs;
      for (let round = 0; round < rounds; round++) {
        const started = performance.now();
        const values = await Promise.all(
          Array.from({ length: sessions }, async (_, session) => {
            if (!limit(`session-${session}`).allowed) {
              rateLimited++;
              return null;
            }
            return cache('market:WAL_DBUSDC:1m', async () => {
              upstreamCalls++;
              return { fetchedAt: now, sourceUpdatedAt: now - 5000 };
            });
          }),
        );
        sourceAgeMs = Math.max(
          sourceAgeMs,
          ...values.flatMap((value) => (value ? [value.fetchedAt - value.sourceUpdatedAt] : [])),
        );
        durations.push(performance.now() - started);
        now += intervalMs;
      }
      const sorted = [...durations].sort((a, b) => a - b);
      measurements.push({
        sessions,
        intervalMs,
        requests: sessions * rounds,
        upstreamCalls,
        rateLimited,
        p95Ms: sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] ?? 0,
        sourceAgeMs,
      });
    }
  }
  expect(measurements).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        sessions: 1,
        intervalMs: 5000,
        requests: 12,
        upstreamCalls: 12,
        rateLimited: 0,
        sourceAgeMs: 5000,
      }),
      expect.objectContaining({
        sessions: 10,
        intervalMs: 5000,
        requests: 120,
        upstreamCalls: 12,
        rateLimited: 0,
        sourceAgeMs: 5000,
      }),
      expect.objectContaining({
        sessions: 50,
        intervalMs: 5000,
        requests: 600,
        upstreamCalls: 12,
        rateLimited: 0,
        sourceAgeMs: 5000,
      }),
      expect.objectContaining({
        sessions: 1,
        intervalMs: 30_000,
        requests: 2,
        upstreamCalls: 2,
        rateLimited: 0,
        sourceAgeMs: 5000,
      }),
      expect.objectContaining({
        sessions: 10,
        intervalMs: 30_000,
        requests: 20,
        upstreamCalls: 2,
        rateLimited: 0,
        sourceAgeMs: 5000,
      }),
      expect.objectContaining({
        sessions: 50,
        intervalMs: 30_000,
        requests: 100,
        upstreamCalls: 2,
        rateLimited: 0,
        sourceAgeMs: 5000,
      }),
    ]),
  );
  expect(measurements.every(({ p95Ms }) => Number.isFinite(p95Ms))).toBe(true);
  process.stdout.write(`Market proxy load measurements: ${JSON.stringify(measurements)}\n`);
});

it('rejects malformed or credential-bearing API origins', () => {
  vi.stubEnv('API_ORIGIN', 'https://user:password@example.test');
  expect(() => backendUrl('/v1/markets')).toThrow('Invalid API origin');
});
