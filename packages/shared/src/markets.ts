import { z } from 'zod';
import { accountHistoryMarketSchema } from './accounts.js';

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
export type SpotMarketData = {
  candles: SpotCandle[] | null;
  trades: SpotTrade[] | null;
  freshness?: {
    status: 'live' | 'stale' | 'unavailable';
    sourceUpdatedAt: number | null;
    fetchedAt?: number;
  }[];
};

export function mergeSpotTrades(
  indexed: SpotTrade[],
  streamed: SpotTrade[],
  limit = 250,
): SpotTrade[] {
  return [...new Map([...streamed, ...indexed].map((trade) => [trade.id, trade])).values()]
    .sort((a, b) => b.time - a.time || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export const intervalSeconds: Record<SpotInterval, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
  '1w': 604800,
};

export function applySpotFills(
  history: SpotCandle[],
  fills: SpotTrade[],
  interval: SpotInterval,
): SpotCandle[] {
  const duration = intervalSeconds[interval] * 1000;
  const monday = interval === '1w' ? 4 * 86_400_000 : 0;
  const candles = new Map(history.map((candle) => [candle.time, candle]));
  for (const fill of fills) {
    const time = Math.floor((fill.time - monday) / duration) * duration + monday;
    const candle = candles.get(time);
    candles.set(time, {
      time,
      open: candle?.open ?? fill.price,
      high: Math.max(candle?.high ?? fill.price, fill.price),
      low: Math.min(candle?.low ?? fill.price, fill.price),
      close: fill.price,
      volume: (candle?.volume ?? 0) + fill.size,
    });
  }
  return [...candles.values()].sort((a, b) => a.time - b.time).slice(-120);
}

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
  return [...trades.values()].sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
}

export const marketIdSchema = accountHistoryMarketSchema;
export type MarketId = z.infer<typeof marketIdSchema>;
export const marketFreshnessSchema = z.object({
  network: z.literal('testnet'),
  market: marketIdSchema,
  source: z.enum(['deepbook-indexer', 'deepbook-rpc']),
  fetchedAt: z.number().int().nonnegative(),
  sourceUpdatedAt: z.number().int().nonnegative().nullable(),
  status: z.enum(['live', 'stale', 'unavailable']),
});
export const spotCandleSchema = z.object({
  time: timestamp,
  open: number.positive(),
  high: number.positive(),
  low: number.positive(),
  close: number.positive(),
  volume: number.nonnegative(),
});
export const spotTradeSchema = z.object({
  id: z.string().min(1),
  time: timestamp,
  price: number.positive(),
  size: number.positive(),
  side: z.enum(['buy', 'sell']),
});
export const marketCandlesResponseSchema = marketFreshnessSchema.extend({
  data: z.array(spotCandleSchema).max(120).nullable(),
});
export const marketTradesResponseSchema = marketFreshnessSchema.extend({
  data: z.array(spotTradeSchema).max(100).nullable(),
});

const assetSchema = z.object({
  symbol: z.string().min(1),
  type: z.string().min(1),
  decimals: z.number().int().min(0).max(18),
});
export const marketCatalogEntrySchema = z.object({
  id: marketIdSchema,
  network: z.literal('testnet'),
  pool: z.string().regex(/^0x[0-9a-f]{64}$/),
  base: assetSchema,
  quote: assetSchema,
  tickSize: z.string().min(1),
  lotSize: z.string().min(1),
  minSize: z.string().min(1),
});
export const marketCatalogResponseSchema = z.object({
  network: z.literal('testnet'),
  status: z.enum(['verified', 'unavailable']),
  fetchedAt: z.number().int().nonnegative(),
  markets: z.array(marketCatalogEntrySchema).max(7),
});

export const marketBookSchema = z
  .object({
    bids: z.array(z.tuple([number.positive(), number.positive()])).max(100),
    asks: z.array(z.tuple([number.positive(), number.positive()])).max(100),
    checkpoint: z.string().regex(/^\d+$/).nullable(),
    checkpointScope: z.literal('observed-before-book'),
  })
  .refine(
    (book) =>
      book.bids.every((level, index) => index === 0 || level[0] < book.bids[index - 1]![0]) &&
      book.asks.every((level, index) => index === 0 || level[0] > book.asks[index - 1]![0]) &&
      (!book.bids[0] || !book.asks[0] || book.bids[0][0] <= book.asks[0][0]),
    'Invalid book ordering',
  );
export const marketBookResponseSchema = marketFreshnessSchema.extend({
  data: marketBookSchema.nullable(),
});

export const marketReferenceResponseSchema = marketFreshnessSchema.extend({
  data: z
    .object({
      baseSymbol: z.enum(['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC']),
      quoteSymbol: z.enum(['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC']),
      lastPrice: number.positive().nullable(),
      prices: z.object({
        SUI: z.union([number.positive(), z.literal(1), z.null()]),
        DBUSDC: z.union([z.literal(1), z.null()]),
        DEEP: number.positive().nullable(),
      }),
      basis: z.literal('last-trade'),
      tradeId: z.string().min(1).nullable(),
    })
    .nullable(),
});
export type MarketReferenceResponse = z.infer<typeof marketReferenceResponseSchema>;
