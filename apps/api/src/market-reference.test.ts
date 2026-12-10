import { expect, it, vi } from 'vitest';
import { createReferenceReader } from './market-reference.js';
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
