import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { registerMarketRoutes } from './markets.js';
import { marketAssetSymbols } from '@whaledex/shared';
import type { MarketId } from '@whaledex/shared';

it('distinguishes quiet markets, indexer outage and recovery without repeating warnings', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ candles: [] }))
    .mockResolvedValueOnce(Response.json({ candles: [] }))
    .mockRejectedValueOnce(new Error('private-provider-token'))
    .mockResolvedValueOnce(Response.json({ candles: [[1000, 1, 2, 1, 2, 4]] }));
  const app = Fastify();
  const warn = vi.spyOn(app.log, 'warn');
  const info = vi.spyOn(app.log, 'info');
  registerMarketRoutes(app, { fetch: read, now: () => 1000010 });
  try {
    const probe = () => app.inject('/v1/markets/SUI_DBUSDC/candles');
    expect((await probe()).json().status).toBe('stale');
    await probe();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'market_source',
        resource: 'candles:1m',
        status: 'stale',
        sourceUpdatedAt: null,
      }),
    );
    expect((await probe()).statusCode).toBe(503);
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable' }));
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private-provider-token');
    expect((await probe()).json().status).toBe('live');
    expect(info).toHaveBeenCalledWith(expect.objectContaining({ status: 'live' }));
  } finally {
    warn.mockRestore();
    info.mockRestore();
    await app.close();
  }
});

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

it('keeps one-sided books available and distinguishes stale source checkpoints', async () => {
  const reader = {
    catalog: async () => {
      throw new Error('unused');
    },
    book: async () => ({
      book: { bid_prices: [], bid_quantities: [], ask_prices: [2], ask_quantities: [3] },
      checkpoint: '42',
      sourceUpdatedAt: 1000,
    }),
  };
  const app = Fastify();
  registerMarketRoutes(app, { reader, now: () => 32000 });
  try {
    const result = await app.inject('/v1/markets/SUI_DBUSDC/book');
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({
      status: 'stale',
      fetchedAt: 32000,
      sourceUpdatedAt: 1000,
      data: { bids: [], asks: [[2, 3]], checkpoint: '42' },
    });
  } finally {
    await app.close();
  }
});

it('reads order book data from the requested verified market', async () => {
  const book = vi.fn(async (market: import('@whaledex/shared').MarketId = 'SUI_DBUSDC') => ({
    book: { bid_prices: [2], bid_quantities: [3], ask_prices: [], ask_quantities: [] },
    checkpoint: '43',
    sourceUpdatedAt: market === 'DEEP_SUI' ? 2000 : 1000,
  }));
  const app = Fastify();
  registerMarketRoutes(app, {
    reader: {
      catalog: async () => {
        throw new Error('unused');
      },
      book,
    },
    now: () => 2010,
  });
  try {
    const result = await app.inject('/v1/markets/DEEP_SUI/book');
    expect(book).toHaveBeenCalledWith('DEEP_SUI');
    expect(result.json()).toMatchObject({
      market: 'DEEP_SUI',
      status: 'live',
      data: { bids: [[2, 3]], asks: [] },
    });
  } finally {
    await app.close();
  }
});

it('publishes catalog entries for all SDK-registered Testnet pools', async () => {
  const app = Fastify();
  registerMarketRoutes(app, {
    reader: {
      catalog: async (id: MarketId = 'SUI_DBUSDC') => {
        return {
          id,
          network: 'testnet',
          pool: '0x' + 'a'.repeat(64),
          base: { symbol: marketAssetSymbols[id][0], type: '0x2::coin::BASE', decimals: 6 },
          quote: { symbol: marketAssetSymbols[id][1], type: '0x2::coin::QUOTE', decimals: 6 },
          tickSize: '1',
          lotSize: '1',
          minSize: '1',
        };
      },
      book: async () => {
        throw new Error('unused');
      },
    },
  });
  try {
    const response = await app.inject('/v1/markets');
    expect(response.statusCode).toBe(200);
    expect(
      response
        .json()
        .markets.map((market: { id: string }) => market.id)
        .sort(),
    ).toEqual((Object.keys(marketAssetSymbols) as MarketId[]).sort());
  } finally {
    await app.close();
  }
});

it('uses the requested market path for indexed candle history', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ candles: [[1000, 1, 2, 1, 2, 4]] })));
  const app = Fastify();
  registerMarketRoutes(app, { fetch: read, now: () => 1000010 });
  try {
    const result = await app.inject('/v1/markets/DEEP_SUI/candles?interval=1m');
    expect(String(read.mock.calls[0]?.[0])).toContain('/ohclv/DEEP_SUI');
    expect(result.json()).toMatchObject({ market: 'DEEP_SUI', data: [{ close: 2 }] });
  } finally {
    await app.close();
  }
});

it('bounds candle windows before querying and treats a successful empty series as empty', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ candles: [] })));
  const app = Fastify();
  registerMarketRoutes(app, { fetch: read, now: () => 2000000 });
  try {
    for (const query of ['limit=121', 'start=20&end=10', 'end=2001', 'interval=1m&extra=1'])
      expect((await app.inject(`/v1/markets/SUI_DBUSDC/candles?${query}`)).statusCode).toBe(400);
    expect(read).not.toHaveBeenCalled();
    expect(
      (
        await app.inject('/v1/markets/SUI_DBUSDC/candles?interval=1h&limit=3&start=1000&end=2000')
      ).json(),
    ).toMatchObject({ status: 'stale', data: [], sourceUpdatedAt: null });
    expect(String(read.mock.calls[0]?.[0])).toContain('start_time=1000');
  } finally {
    await app.close();
  }
});

it('treats a successful empty trade history as stale source data', async () => {
  const read = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
  const app = Fastify();
  registerMarketRoutes(app, { fetch: read, now: () => 2000000 });
  try {
    const result = await app.inject('/v1/markets/SUI_DBUSDC/trades');
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({
      status: 'stale',
      data: [],
      sourceUpdatedAt: null,
    });
  } finally {
    await app.close();
  }
});

it('returns bounded recent trades with stable distinct event identity', async () => {
  const trade = { timestamp: 1000, price: 2, base_volume: 1, type: 'buy' };
  const read = vi.fn<typeof fetch>().mockImplementation(
    async () =>
      new Response(
        JSON.stringify([
          { ...trade, event_digest: 'b' },
          { ...trade, event_digest: 'a' },
          { ...trade, event_digest: 'a' },
        ]),
      ),
  );
  const app = Fastify();
  registerMarketRoutes(app, { fetch: read, now: () => 1000010 });
  try {
    expect((await app.inject('/v1/markets/SUI_DBUSDC/trades?limit=101')).statusCode).toBe(400);
    const result = await app.inject('/v1/markets/SUI_DBUSDC/trades?limit=1&since=999999');
    expect(result.json()).toMatchObject({ data: [{ id: 'a', time: 1000000 }], status: 'live' });
    expect(String(read.mock.calls[0]?.[0])).toContain('start_time=999');
  } finally {
    await app.close();
  }
});
