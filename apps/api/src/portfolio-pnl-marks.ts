import { z } from 'zod';
import { createBoundedFetch } from './read-controls.js';
import {
  marketAssetSymbols,
  type AccountAssetSymbol,
  type AccountHistoryMarket,
} from '@whaledex/shared';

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
  pricesE9?: Partial<Record<AccountAssetSymbol, string>>;
  pricesAsOf?: Partial<Record<AccountAssetSymbol, number>>;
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
    async function load(market: AccountHistoryMarket) {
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
    const markets = Object.keys(marketAssetSymbols) as AccountHistoryMarket[];
    const results = await Promise.allSettled(markets.map(load));
    const rowsByMarket = new Map(
      markets.map((market, index) => [
        market,
        results[index]?.status === 'fulfilled' ? results[index].value : [],
      ]),
    );
    const suiRows = rowsByMarket.get('SUI_DBUSDC') ?? [];
    const marks = new Map<number, PnlMark>();
    for (const at of times) {
      const sui = recentMark(suiRows, at);
      const suiPriceE9 = sui ? toPriceE9(sui.price) : 0n;
      const pricesE9: Partial<Record<AccountAssetSymbol, string>> = { DBUSDC: String(priceScale) };
      const pricesAsOf: Partial<Record<AccountAssetSymbol, number>> = { DBUSDC: at };
      for (const market of markets) {
        const [base, quote] = marketAssetSymbols[market];
        if (quote !== 'DBUSDC') continue;
        const row = recentMark(rowsByMarket.get(market) ?? [], at);
        if (row) {
          pricesE9[base] = String(toPriceE9(row.price));
          pricesAsOf[base] = row.timestamp;
        }
      }
      if (sui) {
        pricesE9.SUI = String(suiPriceE9);
        pricesAsOf.SUI = sui.timestamp;
      }
      if (!pricesE9.DEEP) {
        const deepSui = recentMark(rowsByMarket.get('DEEP_SUI') ?? [], at);
        if (deepSui && sui) {
          pricesE9.DEEP = String((toPriceE9(deepSui.price) * suiPriceE9) / priceScale);
          pricesAsOf.DEEP = Math.min(sui.timestamp, deepSui.timestamp);
        }
      }
      if (!pricesE9.WAL) {
        const walSui = recentMark(rowsByMarket.get('WAL_SUI') ?? [], at);
        if (walSui && sui) {
          pricesE9.WAL = String((toPriceE9(walSui.price) * suiPriceE9) / priceScale);
          pricesAsOf.WAL = Math.min(sui.timestamp, walSui.timestamp);
        }
      }
      const deepAsOf = pricesAsOf.DEEP ?? null;
      const deepPriceE9 = pricesE9.DEEP ? BigInt(pricesE9.DEEP) : 0n;
      marks.set(at, {
        suiPriceE9: suiPriceE9 ? String(suiPriceE9) : null,
        deepPriceE9: deepPriceE9 ? String(deepPriceE9) : null,
        suiAsOf: suiPriceE9 ? (sui?.timestamp ?? null) : null,
        deepAsOf: deepPriceE9 ? deepAsOf : null,
        pricesE9,
        pricesAsOf,
      });
    }
    return {
      marks,
      mayBeTruncated:
        results.some((result) => result.status === 'rejected') ||
        results.some(
          (result) => result.status === 'fulfilled' && result.value.length >= tradeLimit,
        ),
    };
  };
}
