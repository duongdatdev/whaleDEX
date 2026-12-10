import { expect, it } from 'vitest';
import {
  marketBookSchema,
  marketCatalogEntrySchema,
  marketReferenceResponseSchema,
  parseSpotCandles,
  parseSpotTrades,
} from './markets.js';
it('rejects invalid or crossed books while preserving valid one-sided depth', () => {
  const base = { checkpoint: '42', checkpointScope: 'observed-before-book' };
  expect(marketBookSchema.parse({ ...base, bids: [], asks: [[2, 3]] }).asks).toEqual([[2, 3]]);
  expect(() => marketBookSchema.parse({ ...base, bids: [[3, 1]], asks: [[2, 1]] })).toThrow();
  expect(() =>
    marketBookSchema.parse({
      ...base,
      bids: [
        [1, 1],
        [2, 1],
      ],
      asks: [],
    }),
  ).toThrow();
  expect(() => marketBookSchema.parse({ ...base, bids: [], asks: [[1, -1]] })).toThrow();
});
it('accepts only verified Testnet market IDs in the catalog', () => {
  expect(() => marketCatalogEntrySchema.parse({ id: 'SUI_USDC', network: 'mainnet' })).toThrow();
  expect(() => marketCatalogEntrySchema.parse({ id: 'ETH_USDC', network: 'testnet' })).toThrow();
});
it('validates finite OHLCV and stable fill event identity', () => {
  expect(() => parseSpotCandles({ candles: [[1000, 2, 1, 1, 2, 4]] })).toThrow();
  expect(() =>
    parseSpotTrades([
      { event_digest: 'a', timestamp: 1000, price: Infinity, base_volume: 1, type: 'buy' },
    ]),
  ).toThrow();
});
it('keeps unsupported valuation distinct from zero and forbids USD denomination', () => {
  const envelope = {
    network: 'testnet',
    market: 'SUI_DBUSDC',
    source: 'deepbook-indexer',
    fetchedAt: 1,
    sourceUpdatedAt: null,
    status: 'stale',
  };
  expect(
    marketReferenceResponseSchema.parse({
      ...envelope,
      data: {
        baseSymbol: 'SUI',
        quoteSymbol: 'DBUSDC',
        lastPrice: null,
        prices: { SUI: null, DBUSDC: 1, DEEP: null },
        basis: 'last-trade',
        tradeId: null,
      },
    }).data?.prices.SUI,
  ).toBeNull();
  expect(() =>
    marketReferenceResponseSchema.parse({
      ...envelope,
      data: {
        baseSymbol: 'SUI',
        quoteSymbol: 'USD',
        lastPrice: null,
        prices: { SUI: 0, DBUSDC: 1, DEEP: 0 },
        basis: 'last-trade',
        tradeId: null,
      },
    }),
  ).toThrow();
});
