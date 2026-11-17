import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { registerMarketRoutes } from './markets.js';

it('serves validated Testnet history and rejects unknown markets before upstream I/O', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ candles: [[1000, 1, 2, 1, 2, 4]] })));
  const app = Fastify();
  registerMarketRoutes(app, { fetch: read, now: () => 1000010 });
  try {
    expect((await app.inject('/v1/markets/ETH_USDC/candles')).statusCode).toBe(404);
    expect((await app.inject('/v1/markets/SUI_DBUSDC/candles?interval=nope')).statusCode).toBe(400);
    expect(read).not.toHaveBeenCalled();
    const response = await app.inject('/v1/markets/SUI_DBUSDC/candles');
    expect(response.json()).toMatchObject({
      network: 'testnet',
      sourceUpdatedAt: 1000000,
      fetchedAt: 1000010,
      status: 'live',
      data: [{ close: 2 }],
    });
  } finally {
    await app.close();
  }
});

it('never advertises an unverified market when the registry is unavailable', async () => {
  const app = Fastify();
  registerMarketRoutes(app, {
    reader: {
      catalog: async () => {
        throw new Error('provider-secret');
      },
      book: async () => {
        throw new Error('unused');
      },
    },
  });
  try {
    const result = await app.inject('/v1/markets');
    expect(result.statusCode).toBe(503);
    expect(result.json()).toMatchObject({ status: 'unavailable', markets: [] });
    expect(result.body).not.toContain('provider-secret');
  } finally {
    await app.close();
  }
});
