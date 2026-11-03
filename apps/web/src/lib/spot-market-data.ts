import { z } from 'zod';

export const spotIntervals = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'] as const;
export type SpotInterval = (typeof spotIntervals)[number];
export type SpotCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
export type SpotTrade = {
  id: string;
  time: number;
  price: number;
  size: number;
  side: 'buy' | 'sell';
};
export type SpotMarketData = { candles: SpotCandle[] | null; trades: SpotTrade[] | null };

const number = z.number().finite();
const timestamp = z.number().int().positive().max(8_640_000_000_000_000);
const asMilliseconds = (time: number) => (time < 1e12 ? time * 1000 : time);
const candleResponse = z.object({
  candles: z.array(z.tuple([timestamp, number, number, number, number, number])),
});
const tradeResponse = z.array(
  z.object({
    event_digest: z.string().min(1),
    timestamp,
    price: number.positive(),
    base_volume: number.positive(),
    type: z.enum(['buy', 'sell']),
  }),
);

export function parseSpotCandles(value: unknown): SpotCandle[] {
  const candles = new Map<number, SpotCandle>();
  for (const [timestamp, open, high, low, close, volume] of candleResponse.parse(value).candles) {
    if (low <= 0 || low > Math.min(open, close) || high < Math.max(open, close) || volume < 0) {
      throw new Error('Invalid candle from DeepBook');
    }
    const time = asMilliseconds(timestamp);
    candles.set(time, { time, open, high, low, close, volume });
  }
  return [...candles.values()].sort((a, b) => a.time - b.time);
}

export function parseSpotTrades(value: unknown): SpotTrade[] {
  const trades = new Map<string, SpotTrade>();
  for (const trade of tradeResponse.parse(value)) {
    trades.set(trade.event_digest, {
      id: trade.event_digest,
      time: asMilliseconds(trade.timestamp),
      price: trade.price,
      size: trade.base_volume,
      side: trade.type,
    });
  }
  return [...trades.values()].sort((a, b) => b.time - a.time);
}
