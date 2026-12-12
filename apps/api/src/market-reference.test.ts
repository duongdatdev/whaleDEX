import { expect, it, vi } from 'vitest';
import { createReferenceReader } from './market-reference.js';
import { createPortfolioPricesReader } from './market-reference.js';
it('returns unknown valuation for old trades and unsupported DEEP without inventing USD', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockImplementation(
      async () =>
        new Response(
          JSON.stringify([
            { event_digest: 'event', timestamp: 1000, price: 2, base_volume: 1, type: 'buy' },
          ]),
        ),
    );
  const stale = await createReferenceReader(read, () => 2000000)();
  expect(stale).toMatchObject({
    status: 'stale',
    sourceUpdatedAt: 1000000,
    data: { quoteSymbol: 'DBUSDC', prices: { SUI: null, DBUSDC: 1, DEEP: null } },
  });
  expect((await createReferenceReader(read, () => 1000001)()).data?.prices.SUI).toBe(2);
});

it('reads DEEP/SUI references in SUI without implying a USD price', async () => {
  const read = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(
        JSON.stringify([
          { event_digest: 'deep-event', timestamp: 1000, price: 0.02, base_volume: 3, type: 'buy' },
        ]),
      ),
    );
  const result = await createReferenceReader(read, () => 1001000)('DEEP_SUI');
  expect(String(read.mock.calls[0]?.[0])).toContain('/trades/DEEP_SUI');
  expect(result).toMatchObject({
    market: 'DEEP_SUI',
    data: { quoteSymbol: 'SUI', prices: { SUI: 1, DBUSDC: null, DEEP: 0.02 } },
  });
});

it('values recent assets through direct DBUSDC markets or a fresh SUI cross and coalesces reads', async () => {
  const read = vi.fn<typeof fetch>(async (input, init) => {
    if (init?.signal?.aborted) throw new Error('aborted');
    const market = String(input).split('/trades/')[1]?.split('?')[0];
    const prices: Record<string, number> = {
      SUI_DBUSDC: 2,
      DEEP_SUI: 0.5,
      DBUSDT_DBUSDC: 0.99,
      WAL_SUI: 3,
      DBTC_DBUSDC: 100,
    };
    const price = prices[market ?? ''];
    return Response.json(
      price === undefined
        ? []
        : [{ event_digest: market, timestamp: 1000, price, base_volume: 1, type: 'buy' }],
    );
  });
  const reader = createPortfolioPricesReader(read, () => 1_001_000);
  const [first, second] = await Promise.all([reader(), reader()]);
  expect(read).toHaveBeenCalledTimes(7);
  expect(first).toEqual(second);
  expect(first).toEqual(
    expect.arrayContaining([
      { symbol: 'DBUSDC', price: 1, asOf: 1_001_000 },
      { symbol: 'SUI', price: 2, asOf: 1_000_000 },
      { symbol: 'DEEP', price: 1, asOf: 1_000_000 },
      { symbol: 'DBUSDT', price: 0.99, asOf: 1_000_000 },
      { symbol: 'WAL', price: 6, asOf: 1_000_000 },
      { symbol: 'DBTC', price: 100, asOf: 1_000_000 },
    ]),
  );
});
