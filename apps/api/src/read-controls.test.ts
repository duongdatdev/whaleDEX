import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { createBoundedFetch, registerReadControls } from './read-controls.js';
import { createMarketTradesReader } from './market-trades.js';
it('limits read endpoints per client with retry information and allows liveness', async () => {
  let time = 1000;
  const app = Fastify();
  registerReadControls(app, () => time, 1);
  app.get('/v1/markets', async () => ({}));
  app.get('/health', async () => ({}));
  try {
    expect((await app.inject('/v1/markets')).statusCode).toBe(200);
    const limited = await app.inject('/v1/markets');
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBe('60');
    expect((await app.inject('/health')).statusCode).toBe(200);
    time += 60000;
    expect((await app.inject('/v1/markets')).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});

it('uses per-client IPs only when Fastify trustProxy is explicitly configured', async () => {
  const app = Fastify({ trustProxy: true });
  registerReadControls(app, Date.now, 1);
  app.get('/v1/markets', async () => ({}));
  try {
    const a = { url: '/v1/markets', headers: { 'x-forwarded-for': '198.51.100.10' } };
    const b = { url: '/v1/markets', headers: { 'x-forwarded-for': '198.51.100.11' } };
    expect((await app.inject(a)).statusCode).toBe(200);
    expect((await app.inject(a)).statusCode).toBe(429);
    expect((await app.inject(b)).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});

it('budgets source requests globally across readers and restores budget after a minute', async () => {
  let time = 1000;
  const read = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}));
  const first = createBoundedFetch(read, 1000, 12, 120, () => time);
  const second = createBoundedFetch(read, 1000, 12, 120, () => time);
  for (let index = 0; index < 120; index++) await first(`https://one.example/${index}`);
  await expect(second('https://two.example/data')).rejects.toThrow('UPSTREAM_RATE_LIMIT');
  time += 60_000;
  await expect(second('https://two.example/data')).resolves.toBeInstanceOf(Response);
  expect(read).toHaveBeenCalledTimes(121);
});
it('aborts slow upstream fetches and bounds concurrent provider reads', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
  const bounded = createBoundedFetch(read, 10, 1);
  const first = bounded('https://example.test');
  await expect(bounded('https://example.test')).rejects.toThrow('UPSTREAM_BUSY');
  await expect(first).rejects.toThrow('aborted');
});

it('coalesces only public indexer reads and keeps their upstream timestamps intact', async () => {
  const upstream = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json([{ timestamp: 1000, price: 2 }]));
  vi.stubGlobal('fetch', upstream);
  const bounded = createBoundedFetch();
  const url = 'https://deepbook-indexer.testnet.mystenlabs.com/trades/SUI_DBUSDC?limit=1';
  const [first, second] = await Promise.all([bounded(url), bounded(url)]);
  expect(await first.json()).toEqual([{ timestamp: 1000, price: 2 }]);
  expect(await second.json()).toEqual([{ timestamp: 1000, price: 2 }]);
  expect(upstream).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});
it('exposes a direct validated reader with stale trade source timestamps for workers', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json([
        { event_digest: 'a', timestamp: 1000, price: 2, base_volume: 1, type: 'buy' },
      ]),
    );
  const result = await createMarketTradesReader(read, () => 2000000)({ limit: 100 });
  expect(result).toMatchObject({
    status: 'stale',
    sourceUpdatedAt: 1000000,
    fetchedAt: 2000000,
    data: [{ id: 'a', time: 1000000, price: 2 }],
  });
});

it('keeps a successful empty worker trade history stale with no source timestamp', async () => {
  const read = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
  const result = await createMarketTradesReader(read, () => 2000000)();
  expect(result).toMatchObject({
    status: 'stale',
    sourceUpdatedAt: null,
    fetchedAt: 2000000,
    data: [],
  });
});
