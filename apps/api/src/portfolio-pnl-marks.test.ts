import { expect, it, vi } from 'vitest';
import { createPortfolioPnlMarkReader } from './portfolio-pnl-marks.js';

it('carries recent historical marks with source timestamps and rejects future and expired trades', async () => {
  const at = Date.UTC(2026, 11, 8, 12);
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (request) =>
    Response.json(
      String(request).includes('/DEEP_SUI')
        ? [{ timestamp: at - 30000, price: 0.02 }]
        : String(request).includes('/SUI_DBUSDC')
          ? [
              { timestamp: at + 1, price: 9 },
              { timestamp: at - 10000, price: 2.5 },
              { timestamp: at - 30000, price: 2.4 },
            ]
          : String(request).includes('/DBTC_DBUSDC')
            ? [{ timestamp: at - 20000, price: 65000 }]
            : [],
    ),
  );
  const { marks, mayBeTruncated } = await createPortfolioPnlMarkReader(fetcher)([
    at,
    at - 60000,
    at + 12 * 60 * 60 * 1000,
    at + 8 * 24 * 60 * 60 * 1000,
  ]);
  expect(mayBeTruncated).toBe(false);
  expect(marks.get(at)?.pricesE9?.DBTC).toBe('65000000000000');
  expect(marks.get(at)).toMatchObject({
    suiPriceE9: '2500000000',
    deepPriceE9: '50000000',
    suiAsOf: at - 10000,
    deepAsOf: at - 30000,
  });
  expect(marks.get(at - 60000)).toMatchObject({ suiPriceE9: null, deepPriceE9: null });
  expect(marks.get(at + 12 * 60 * 60 * 1000)).toMatchObject({
    suiPriceE9: '9000000000',
    deepPriceE9: '180000000',
    suiAsOf: at + 1,
  });
  expect(marks.get(at + 8 * 24 * 60 * 60 * 1000)).toMatchObject({
    suiPriceE9: null,
    deepPriceE9: null,
  });
});
