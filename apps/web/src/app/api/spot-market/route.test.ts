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
