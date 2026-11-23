import { expect, it } from 'vitest';
import { parseSpotCandles, parseSpotTrades } from './spot-market-data';

it('normalizes indexer timestamps and orders OHLCV from oldest to newest', () => {
  expect(
    parseSpotCandles({
      candles: [
        [1796577360000, 1.77, 2, 1.76, 1.98, 1],
        [1796285160, 1.75, 1.78, 1.74, 1.77, 1.1],
      ],
    }),
  ).toEqual([
    { time: 1796285160000, open: 1.75, high: 1.78, low: 1.74, close: 1.77, volume: 1.1 },
    { time: 1796577360000, open: 1.77, high: 2, low: 1.76, close: 1.98, volume: 1 },
  ]);
  expect(() => parseSpotCandles({ candles: [[1796577360000, 1.77, 2, 1.98, 1.76, 1]] })).toThrow(
    'Invalid candle',
  );
});

it('keeps separate fills from the same order and removes repeated events', () => {
  const fill = {
    timestamp: 1796577413045,
    price: 2,
    base_volume: 0.6,
    type: 'buy',
    trade_id: 'same-maker-order',
  };
  expect(
    parseSpotTrades([
      { ...fill, event_digest: 'event-1' },
      { ...fill, event_digest: 'event-1' },
      { ...fill, event_digest: 'event-2', base_volume: 0.4 },
    ]),
  ).toEqual([
    { id: 'event-1', time: fill.timestamp, price: 2, size: 0.6, side: 'buy' },
    { id: 'event-2', time: fill.timestamp, price: 2, size: 0.4, side: 'buy' },
  ]);
});

it('deduplicates stream replays before adding candle volume', async () => {
  const { mergeSpotTrades, applySpotFills } = await import('@whaledex/shared');
  const fill = { id: 'same', time: 1000, price: 2, size: 3, side: 'buy' as const };
  const fills = mergeSpotTrades([], [fill, fill]);
  expect(fills).toHaveLength(1);
  expect(applySpotFills([], fills, '1m')[0]?.volume).toBe(3);
});
