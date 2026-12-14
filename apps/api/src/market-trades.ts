import {
  marketIdSchema,
  marketTradesResponseSchema,
  parseSpotTrades,
  type MarketId,
} from '@whaledex/shared';
import { z } from 'zod';
import { createBoundedFetch } from './read-controls.js';
const optionsSchema = z
  .object({
    market: marketIdSchema.default('SUI_DBUSDC'),
    limit: z.number().int().min(1).max(100).default(15),
    since: z.number().int().nonnegative().optional(),
  })
  .strict();
export function createMarketTradesReader(read: typeof fetch = fetch, now: () => number = Date.now) {
  const fetchData = createBoundedFetch(read);
  return async (options: { market?: MarketId; limit?: number; since?: number } = {}) => {
    const query = optionsSchema.parse(options);
    const fetchedAt = now();
    if (query.since !== undefined && query.since > fetchedAt)
      throw new Error('INVALID_TRADE_RANGE');
    const base = {
      network: 'testnet' as const,
      market: query.market,
      source: 'deepbook-indexer' as const,
      fetchedAt,
    };
    try {
      const url = new URL(`https://deepbook-indexer.testnet.mystenlabs.com/trades/${query.market}`);
      url.searchParams.set('limit', String(query.limit));
      url.searchParams.set(
        'start_time',
        String(
          query.since === undefined
            ? Math.max(0, Math.floor(fetchedAt / 300000) * 300 - 365 * 86400)
            : Math.floor(query.since / 1000),
        ),
      );
      const response = await fetchData(url);
      if (!response.ok) throw new Error();
      const data = parseSpotTrades(await response.json())
        .filter((trade) => trade.time >= (query.since ?? 0))
        .slice(0, query.limit);
      if (data.some((trade) => trade.time > fetchedAt)) throw new Error();
      const sourceUpdatedAt = data[0]?.time ?? null;
      return marketTradesResponseSchema.parse({
        ...base,
        sourceUpdatedAt,
        status: sourceUpdatedAt !== null && fetchedAt - sourceUpdatedAt < 60000 ? 'live' : 'stale',
        data,
      });
    } catch {
      return marketTradesResponseSchema.parse({
        ...base,
        sourceUpdatedAt: null,
        status: 'unavailable',
        data: null,
      });
    }
  };
}

export type AlertTradeRange = { from: number; to: number };
export type AlertTradeRangeResult = {
  trades: { id: string; time: number; price: number }[];
  cursorAt: number;
  complete: boolean;
  gap?: { from: number; to: number };
};

export function createAlertTradesReader(
  read: typeof fetch = fetch,
  now: () => number = Date.now,
  maxPages = 64,
) {
  const fetchData = createBoundedFetch(read);
  return async ({ from, to }: AlertTradeRange): Promise<AlertTradeRangeResult> => {
    const fetchedAt = now();
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to < from)
      throw new Error('INVALID_TRADE_RANGE');
    const boundedTo = Math.min(to, fetchedAt);
    const firstSecond = Math.floor(from / 1000);
    const endSecond = Math.ceil(boundedTo / 1000);
    if (endSecond <= firstSecond) return { trades: [], cursorAt: boundedTo, complete: true };

    const trades = new Map<string, { id: string; time: number; price: number }>();
    let pages = 0;
    let gap: { from: number; to: number } | undefined;

    async function readWindow(startSecond: number, endSecondExclusive: number): Promise<void> {
      if (gap || endSecondExclusive <= startSecond) return;
      if (pages >= maxPages) {
        gap = { from: Math.max(from, startSecond * 1000), to: boundedTo };
        return;
      }
      pages++;
      const url = new URL('https://deepbook-indexer.testnet.mystenlabs.com/trades/SUI_DBUSDC');
      url.searchParams.set('limit', '100');
      url.searchParams.set('start_time', String(startSecond));
      url.searchParams.set('end_time', String(endSecondExclusive));
      const response = await fetchData(url);
      if (!response.ok) throw new Error('ALERT_TRADE_SOURCE_UNAVAILABLE');
      const payload: unknown = await response.json();
      const receivedCount = Array.isArray(payload) ? payload.length : 0;
      const page = parseSpotTrades(payload).filter(
        (trade) => trade.time >= from && trade.time < boundedTo,
      );
      if (receivedCount < 100) {
        for (const trade of page) trades.set(trade.id, trade);
        return;
      }
      if (endSecondExclusive - startSecond <= 1) {
        gap = { from: Math.max(from, startSecond * 1000), to: boundedTo };
        return;
      }
      const middle = startSecond + Math.floor((endSecondExclusive - startSecond) / 2);
      await readWindow(startSecond, middle);
      await readWindow(middle, endSecondExclusive);
    }

    await readWindow(firstSecond, endSecond);
    const cursorAt = gap?.from ?? boundedTo;
    return {
      trades: [...trades.values()].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id)),
      cursorAt,
      complete: !gap,
      ...(gap ? { gap } : {}),
    };
  };
}
