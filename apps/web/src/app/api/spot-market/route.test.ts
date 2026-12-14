import { afterEach, expect, it, vi } from 'vitest';
import { GET } from './route';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('validates Fastify envelopes and preserves freshness through same-origin compatibility', async () => {
  vi.stubEnv('API_ORIGIN', 'http://localhost:3999');
  const envelope = {
    network: 'testnet',
    market: 'SUI_DBUSDC',
    source: 'deepbook-indexer',
    status: 'stale',
    fetchedAt: 100000,
    sourceUpdatedAt: 1000,
  };
  const read = vi
    .fn()
    .mockImplementation(async (url: URL) =>
      Response.json(
        String(url).includes('/candles')
          ? { ...envelope, data: [] }
          : { ...envelope, data: [{ id: 'event', time: 1000, price: 2, size: 1, side: 'buy' }] },
      ),
    );
  vi.stubGlobal('fetch', read);
  const response = await GET(new Request('http://localhost/api/spot-market?interval=1h'));
  const body = await response.json();
  expect(body).toMatchObject({
    candles: [],
    trades: [{ id: 'event' }],
    freshness: [
      { status: 'stale', sourceUpdatedAt: 1000 },
      { status: 'stale', sourceUpdatedAt: 1000 },
    ],
  });
  expect(String(read.mock.calls[0]?.[0])).toContain('localhost:3999');
});
it('does not pass malformed upstream payloads through to chart consumers', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data: [{ fake: true }] })));
  const response = await GET(new Request('http://localhost/api/spot-market?interval=1m'));
  expect(await response.json()).toMatchObject({ candles: null, trades: null });
});
it('routes each selected allowlisted market to its own candle and trade resources', async () => {
  vi.stubEnv('API_ORIGIN', 'http://localhost:3999');
  const read = vi.fn().mockResolvedValue(
    Response.json({
      network: 'testnet',
      market: 'DEEP_SUI',
      source: 'deepbook-indexer',
      status: 'fresh',
      fetchedAt: 100000,
      sourceUpdatedAt: 1000,
      data: [],
    }),
  );
  vi.stubGlobal('fetch', read);
  await GET(new Request('http://localhost/api/spot-market?market=DEEP_SUI&interval=1h'));
  expect(read).toHaveBeenCalledTimes(2);
  expect(read.mock.calls.map(([url]) => String(url))).toEqual([
    'http://localhost:3999/v1/markets/DEEP_SUI/candles?interval=1h',
    'http://localhost:3999/v1/markets/DEEP_SUI/trades?interval=1h',
  ]);
});

it('serves fifty concurrent sessions from two coalesced public reads under per-client limits', async () => {
  vi.stubEnv('API_ORIGIN', 'http://localhost:3999');
  vi.stubEnv('MARKET_READ_TRUST_FORWARDED_IP', 'true');
  const envelope = {
    network: 'testnet',
    market: 'WAL_DBUSDC',
    source: 'deepbook-indexer',
    status: 'live',
    fetchedAt: Date.now(),
    sourceUpdatedAt: Date.now(),
  };
  const read = vi.fn(async (url: URL) =>
    Response.json(
      String(url).includes('/candles')
        ? { ...envelope, data: [] }
        : { ...envelope, data: [{ id: 'trade', time: 1, price: 2, size: 1, side: 'buy' }] },
    ),
  );
  vi.stubGlobal('fetch', read);
  const latencies: number[] = [];
  const responses = await Promise.all(
    Array.from({ length: 50 }, async (_, index) => {
      const started = performance.now();
      const response = await GET(
        new Request('http://localhost/api/spot-market?market=WAL_DBUSDC&interval=4h', {
          headers: { 'x-real-ip': `198.51.100.${index + 1}` },
        }),
      );
      latencies.push(performance.now() - started);
      return response;
    }),
  );
  const orderedLatencies = [...latencies].sort((a, b) => a - b);
  const p95 = orderedLatencies[Math.ceil(orderedLatencies.length * 0.95) - 1] ?? 0;
  expect(responses.every((response) => response.status === 200)).toBe(true);
  expect(responses.filter((response) => response.status === 429)).toHaveLength(0);
  expect(read).toHaveBeenCalledTimes(2);
  expect(Number.isFinite(p95)).toBe(true);
});

it('preserves upstream Retry-After when the API proxy rate-limits a market read', async () => {
  vi.stubEnv('API_ORIGIN', 'http://localhost:3999');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json(
        { error: 'READ_RATE_LIMIT' },
        { status: 429, headers: { 'Retry-After': '23' } },
      ),
    ),
  );
  const response = await GET(
    new Request('http://localhost/api/spot-market?market=DBTC_DBUSDC&interval=1d'),
  );
  expect(response.status).toBe(429);
  expect(response.headers.get('Retry-After')).toBe('23');
});

it('reports an invalid API_ORIGIN as configuration failure without forwarding credentials', async () => {
  vi.stubEnv('API_ORIGIN', 'https://user:secret@example.test');
  const read = vi.fn();
  vi.stubGlobal('fetch', read);
  const response = await GET(new Request('http://localhost/api/spot-market?interval=1m'));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'Market source is unavailable.' });
  expect(read).not.toHaveBeenCalled();
});
