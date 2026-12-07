import { z } from 'zod';
import { createBoundedFetch } from './read-controls.js';

const indexer = 'https://deepbook-indexer.testnet.mystenlabs.com';
export const freshPnlMarkMs = 6 * 60 * 60 * 1000;
const maximumMarkAgeMs = 7 * 24 * 60 * 60 * 1000;
const tradeLimit = 500;
const priceScale = 1_000_000_000n;
const rowsSchema = z.array(
  z.object({
    timestamp: z.number().int().positive(),
    price: z.number().finite().positive().max(1_000_000),
  }),
);

export type PnlMark = {
  suiPriceE9: string | null;
  deepPriceE9: string | null;
  suiAsOf: number | null;
  deepAsOf: number | null;
};

function toPriceE9(price: number) {
  return BigInt(price.toFixed(9).replace('.', ''));
}

function recentMark(rows: z.infer<typeof rowsSchema>, at: number) {
  return rows.find(({ timestamp }) => timestamp <= at && timestamp >= at - maximumMarkAgeMs);
}

/** Mark a wallet's supported assets using only observations already available at each fill time. */
export function createPortfolioPnlMarkReader(fetcher: typeof fetch = fetch) {
  const request = createBoundedFetch(fetcher);
  return async (times: readonly number[]) => {
    if (times.some((at) => !Number.isSafeInteger(at) || at <= 0))
      throw new Error('Invalid mark timestamps');
    if (!times.length) return { marks: new Map<number, PnlMark>(), mayBeTruncated: false };
    const first = Math.min(...times) - maximumMarkAgeMs;
    const last = Math.max(...times);
    async function load(market: 'SUI_DBUSDC' | 'DEEP_SUI') {
      const url = new URL('/trades/' + market, indexer);
      url.searchParams.set('start_time', String(Math.max(0, Math.floor(first / 1000))));
      url.searchParams.set('end_time', String(Math.ceil(last / 1000)));
      url.searchParams.set('limit', String(tradeLimit));
      const response = await request(url, { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error('Historical marks unavailable');
      const rows = rowsSchema.parse(await response.json());
      return rows
        .map(({ timestamp, price }) => ({
          timestamp: timestamp < 1_000_000_000_000 ? timestamp * 1000 : timestamp,
          price,
        }))
        .sort((a, b) => b.timestamp - a.timestamp);
    }
    const [suiResult, deepResult] = await Promise.allSettled([
      load('SUI_DBUSDC'),
      load('DEEP_SUI'),
    ]);
    const suiRows = suiResult.status === 'fulfilled' ? suiResult.value : [];
    const deepRows = deepResult.status === 'fulfilled' ? deepResult.value : [];
    const marks = new Map<number, PnlMark>();
    for (const at of times) {
      const sui = recentMark(suiRows, at);
      const deep = recentMark(deepRows, at);
      const suiPriceE9 = sui ? toPriceE9(sui.price) : 0n;
      const deepPriceE9 = deep ? (toPriceE9(deep.price) * suiPriceE9) / priceScale : 0n;
      marks.set(at, {
        suiPriceE9: suiPriceE9 ? String(suiPriceE9) : null,
        deepPriceE9: deepPriceE9 ? String(deepPriceE9) : null,
        suiAsOf: suiPriceE9 ? (sui?.timestamp ?? null) : null,
        deepAsOf: deepPriceE9 && sui && deep ? Math.min(sui.timestamp, deep.timestamp) : null,
      });
    }
    return {
      marks,
      mayBeTruncated:
        suiResult.status === 'rejected' ||
        deepResult.status === 'rejected' ||
        suiRows.length >= tradeLimit ||
        deepRows.length >= tradeLimit,
    };
  };
}
