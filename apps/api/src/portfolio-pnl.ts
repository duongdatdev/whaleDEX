import { z } from 'zod';
import { testnetPools } from '@mysten/deepbook-v3';
import { createBoundedFetch } from './read-controls.js';
import { marketAssetSymbols, type AccountHistoryMarket } from '@whaledex/shared';

export const pnlMarkets = Object.keys(marketAssetSymbols) as AccountHistoryMarket[];
export type PnlMarket = AccountHistoryMarket;
export type PnlFill = {
  id: string;
  digest: string;
  market: PnlMarket;
  time: number;
  side: 'buy' | 'sell';
  baseRaw: string;
  quoteRaw: string;
  feeRaw: string;
  feeAsset: 'DBUSDC' | 'DEEP' | 'SUI' | 'DBUSDT' | 'WAL' | 'DBTC';
};

const rawFill = z.object({
  event_digest: z.string().min(1),
  digest: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
  timestamp: z.number().int().positive(),
  base_volume: z.number().finite().positive(),
  quote_volume: z.number().finite().nonnegative(),
  taker_is_bid: z.boolean(),
  maker_balance_manager_id: z.string().regex(/^0x[a-f0-9]{64}$/),
  taker_balance_manager_id: z.string().regex(/^0x[a-f0-9]{64}$/),
  maker_order_id: z.string().regex(/^\d+$/),
  taker_order_id: z.string().regex(/^\d+$/),
});
const event = z.object({
  eventType: z.string(),
  json: z.object({
    pool_id: z.string(),
    maker_order_id: z.string().regex(/^\d+$/),
    taker_order_id: z.string().regex(/^\d+$/),
    timestamp: z.union([z.string(), z.number()]),
    base_quantity: z.union([z.string(), z.number()]),
    quote_quantity: z.union([z.string(), z.number()]),
    maker_balance_manager_id: z.string().regex(/^0x[a-f0-9]{64}$/),
    taker_balance_manager_id: z.string().regex(/^0x[a-f0-9]{64}$/),
    taker_is_bid: z.boolean(),
    maker_fee: z.union([z.string(), z.number()]),
    taker_fee: z.union([z.string(), z.number()]),
    maker_fee_is_deep: z.boolean(),
    taker_fee_is_deep: z.boolean(),
  }),
});
const integer = (value: string | number) => {
  const text = String(value);
  if (!/^\d+$/.test(text)) throw new Error('Invalid on-chain amount');
  return BigInt(text);
};
const units = (value: bigint, decimals: number) => Number(value) / 10 ** decimals;
const safeUnits = (value: bigint, decimals: number) =>
  value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)
    ? units(value, decimals)
    : null;

/** Read bounded Testnet fills and attribute each one to its verified pool event. */
export function createPortfolioPnlFillReader(
  read: typeof fetch = fetch,
  now = Date.now,
  loadTransactionEvents?: (digest: string) => Promise<unknown>,
) {
  const fetchData = createBoundedFetch(read);
  return async (manager: string) => {
    if (!loadTransactionEvents) throw new Error('On-chain fill verification unavailable');
    const since = Math.floor((now() - 365 * 86400000) / 1000);
    const responses: {
      market: PnlMarket;
      fills: PnlFill[];
      mayBeTruncated: boolean;
      skippedSelfMatches: number;
    }[] = [];
    for (const market of pnlMarkets) {
      let roleRows: z.infer<typeof rawFill>[][];
      try {
        roleRows = await Promise.all(
          (['maker', 'taker'] as const).map(async (role) => {
            const url = new URL(
              '/trades/' + market,
              'https://deepbook-indexer.testnet.mystenlabs.com',
            );
            url.searchParams.set('limit', '100');
            url.searchParams.set('start_time', String(since));
            url.searchParams.set(role + '_balance_manager_id', manager);
            const response = await fetchData(url, {
              cache: 'no-store',
              signal: AbortSignal.timeout(6000),
            });
            if (!response.ok) throw new Error('Portfolio fill history unavailable');
            const payload: unknown = await response.json();
            if (!Array.isArray(payload)) throw new Error('Invalid portfolio fill history');
            return payload.map((row) => rawFill.parse(row));
          }),
        );
      } catch {
        responses.push({ market, fills: [], mayBeTruncated: true, skippedSelfMatches: 0 });
        continue;
      }
      const roleUnique = new Map(roleRows.flat().map((fill) => [fill.event_digest, fill]));
      const records = [...roleUnique.values()];
      const transactions = new Map<string, z.infer<typeof event>[]>();
      let unavailableTransactions = 0;
      const digests = [...new Set(records.map((fill) => fill.digest))];
      for (let offset = 0; offset < digests.length; offset += 6) {
        await Promise.all(
          digests.slice(offset, offset + 6).map(async (digest) => {
            const result = await loadTransactionEvents(digest).catch(() => null);
            if (!result) {
              unavailableTransactions++;
              return;
            }
            try {
              const record = z
                .object({
                  Transaction: z
                    .object({
                      events: z
                        .array(z.object({ eventType: z.string(), json: z.unknown() }))
                        .optional(),
                    })
                    .optional(),
                })
                .parse(result);
              transactions.set(
                digest,
                (record.Transaction?.events ?? [])
                  .filter((item) => item.eventType.endsWith('::order_info::OrderFilled'))
                  .map((item) => event.parse(item)),
              );
            } catch {
              unavailableTransactions++;
            }
          }),
        );
      }
      const unique = new Map<string, PnlFill>();
      const consumedEvents = new Map<string, Set<number>>();
      let unmatchedEvents = 0;
      let skippedSelfMatches = 0;
      for (const fill of records) {
        const isMaker = fill.maker_balance_manager_id === manager;
        const isTaker = fill.taker_balance_manager_id === manager;
        if (isMaker && isTaker) {
          skippedSelfMatches++;
          continue;
        }
        const role: 'maker' | 'taker' | null = isMaker ? 'maker' : isTaker ? 'taker' : null;
        if (!role) continue;
        const indexedTime =
          fill.timestamp < 1_000_000_000_000 ? fill.timestamp * 1000 : fill.timestamp;
        if (indexedTime > now() || indexedTime < now() - 365 * 86400000) continue;
        const events = transactions.get(fill.digest) ?? [];
        const consumed = consumedEvents.get(fill.digest) ?? new Set<number>();
        consumedEvents.set(fill.digest, consumed);
        const expectedPool = testnetPools[market]!.address.toLowerCase();
        const eventIndex = events.findIndex((candidate, index) => {
          if (consumed.has(index)) return false;
          const item = candidate.json;
          const timestamp = Number(item.timestamp);
          const eventTime = timestamp < 1_000_000_000_000 ? timestamp * 1000 : timestamp;
          return (
            item.pool_id.toLowerCase() === expectedPool &&
            item.maker_order_id === fill.maker_order_id &&
            item.taker_order_id === fill.taker_order_id &&
            item.maker_balance_manager_id === fill.maker_balance_manager_id &&
            item.taker_balance_manager_id === fill.taker_balance_manager_id &&
            Math.abs(eventTime - indexedTime) < 1000
          );
        });
        if (eventIndex < 0) {
          unmatchedEvents++;
          continue;
        }
        consumed.add(eventIndex);
        const exact = events[eventIndex]!.json;
        const rawEventTime = Number(exact.timestamp);
        const time = rawEventTime < 1_000_000_000_000 ? rawEventTime * 1000 : rawEventTime;
        if (time > now() || time < now() - 365 * 86400000) continue;
        const feeIsDeep = role === 'maker' ? exact.maker_fee_is_deep : exact.taker_fee_is_deep;
        const side = (role === 'taker' ? exact.taker_is_bid : !exact.taker_is_bid) ? 'buy' : 'sell';
        const [baseAsset, quoteAsset] = marketAssetSymbols[market];
        unique.set(fill.event_digest, {
          id: market + ':' + fill.digest + ':' + eventIndex,
          digest: fill.digest,
          market,
          time,
          side,
          baseRaw: String(integer(exact.base_quantity)),
          quoteRaw: String(integer(exact.quote_quantity)),
          feeRaw: String(integer(role === 'maker' ? exact.maker_fee : exact.taker_fee)),
          feeAsset: feeIsDeep ? 'DEEP' : side === 'buy' ? quoteAsset : baseAsset,
        });
      }
      responses.push({
        market,
        fills: [...unique.values()],
        mayBeTruncated:
          roleRows.some((rows) => rows.length >= 100) ||
          unavailableTransactions > 0 ||
          unmatchedEvents > 0 ||
          skippedSelfMatches > 0,
        skippedSelfMatches,
      });
    }
    return {
      fills: [
        ...new Map(responses.flatMap((item) => item.fills).map((fill) => [fill.id, fill])).values(),
      ].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id)),
      mayBeTruncated: responses.some((item) => item.mayBeTruncated),
      skippedSelfMatches: responses.reduce((total, item) => total + item.skippedSelfMatches, 0),
    };
  };
}

export function calculatePortfolioPnl({
  fills,
  balances,
  suiPrice,
  mayBeTruncated,
  activity,
}: {
  fills: PnlFill[];
  balances: { SUI: bigint; DBUSDC: bigint; DEEP: bigint };
  suiPrice: number | null;
  mayBeTruncated: boolean;
  activity?: {
    available: boolean;
    mayBeTruncated: boolean;
    observedActivity: number;
    managerTransfers: { deltas: Partial<Record<'SUI' | 'DBUSDC' | 'DEEP', string>> }[];
    walletSwaps: number;
    externalTransfers: number;
    unclassifiedActivity: number;
    walletGasSuiRaw: string;
  };
}) {
  const scoped = fills.filter((fill) => fill.market === 'SUI_DBUSDC');
  const lots: { size: bigint; cost: bigint }[] = [];
  let realizedRaw = 0n;
  let unknownBasis = false;
  let unpricedFees = 0;
  for (const fill of scoped) {
    const base = BigInt(fill.baseRaw);
    const quote = BigInt(fill.quoteRaw);
    const fee = BigInt(fill.feeRaw);
    if (fee > 0n && fill.feeAsset === 'DEEP') unpricedFees++;
    if (fill.side === 'buy') {
      const acquired = base - (fill.feeAsset === 'SUI' ? fee : 0n);
      if (acquired <= 0n) {
        unknownBasis = true;
        continue;
      }
      lots.push({ size: acquired, cost: quote + (fill.feeAsset === 'DBUSDC' ? fee : 0n) });
      continue;
    }
    let remaining = base + (fill.feeAsset === 'SUI' ? fee : 0n);
    let basis = 0n;
    while (remaining > 0n && lots.length) {
      const lot = lots[0]!;
      const matched = remaining < lot.size ? remaining : lot.size;
      const basisPart = matched === lot.size ? lot.cost : (lot.cost * matched) / lot.size;
      basis += basisPart;
      lot.size -= matched;
      lot.cost -= basisPart;
      remaining -= matched;
      if (lot.size === 0n) lots.shift();
    }
    if (remaining > 0n) unknownBasis = true;
    else realizedRaw += quote - (fill.feeAsset === 'DBUSDC' ? fee : 0n) - basis;
  }
  const knownUnits = lots.reduce((sum, lot) => sum + lot.size, 0n);
  const hasManagerSuiTransfer =
    activity?.managerTransfers.some(({ deltas }) => BigInt(deltas.SUI ?? '0') !== 0n) ?? false;
  if (balances.SUI !== knownUnits || mayBeTruncated || hasManagerSuiTransfer) unknownBasis = true;
  const costBasisRaw = lots.reduce((sum, lot) => sum + lot.cost, 0n);
  const sui = safeUnits(balances.SUI, 9);
  const cash = safeUnits(balances.DBUSDC, 6);
  const costBasis = safeUnits(costBasisRaw, 6);
  const realized = safeUnits(realizedRaw, 6);
  const unrealized =
    !unknownBasis && balances.DEEP === 0n && suiPrice !== null && costBasis !== null && sui !== null
      ? sui * suiPrice - costBasis
      : null;
  const currentValue =
    suiPrice === null || balances.DEEP > 0n || cash === null || sui === null
      ? null
      : cash + sui * suiPrice;
  const unsupportedMarkets = [
    ...new Set(fills.map((fill) => fill.market).filter((market) => market !== 'SUI_DBUSDC')),
  ];
  const reasons = [
    ...(mayBeTruncated ? ['Fill history reached the indexer limit.'] : []),
    'External deposits, withdrawals, and swaps are not included in this observed ledger.',
    ...(activity?.available ? [] : ['Wallet activity could not be checked for manager transfers.']),
    ...(activity?.mayBeTruncated ? ['Recent wallet activity reached the provider limit.'] : []),
    ...(hasManagerSuiTransfer ? ['A manager SUI transfer has no observed FIFO basis.'] : []),
    ...(activity?.unclassifiedActivity
      ? ['Some recent wallet transactions could not be classified.']
      : []),
    ...(unknownBasis ? ['Some SUI balance has no observed FIFO acquisition basis.'] : []),
    ...(unpricedFees ? ['DEEP-denominated fees have no verified DBUSDC conversion.'] : []),
    ...(unsupportedMarkets.length ? ['DEEP_SUI fills are observed but not valued in DBUSDC.'] : []),
    ...(suiPrice === null ? ['Current SUI/DBUSDC price is unavailable.'] : []),
    ...(sui === null || cash === null || costBasis === null || realized === null
      ? ['A raw balance exceeds the safe numeric display range.']
      : []),
  ];
  return {
    realized: unknownBasis || unpricedFees ? null : realized,
    unrealized,
    currentValue,
    coverage: {
      observedFills: fills.length,
      mayBeTruncated,
      outsideTransfersKnown: false as const,
      activityAvailable: activity?.available ?? false,
      activityMayBeTruncated: activity?.mayBeTruncated ?? false,
      observedActivity: activity?.observedActivity ?? 0,
      managerTransfers: activity?.managerTransfers.length ?? 0,
      walletSwaps: activity?.walletSwaps ?? 0,
      externalTransfers: activity?.externalTransfers ?? 0,
      unclassifiedActivity: activity?.unclassifiedActivity ?? 0,
      walletGasSuiRaw: activity?.walletGasSuiRaw ?? '0',
      unsupportedMarkets,
      unknownBasisAssets: [
        ...(balances.SUI !== knownUnits || mayBeTruncated || hasManagerSuiTransfer ? ['SUI'] : []),
        ...(balances.DEEP > 0n ? ['DEEP'] : []),
      ],
      unpricedFees,
      complete: false,
      reasons,
    },
  };
}
