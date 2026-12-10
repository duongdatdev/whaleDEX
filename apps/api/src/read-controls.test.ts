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
