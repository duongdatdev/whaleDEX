import {
  portfolioWalletSchema,
  portfolioHistorySchema,
  portfolioPnlSchema,
  type PortfolioWallet,
  type PortfolioHistory,
} from '@whaledex/shared';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { parseBody } from './wallet-session.js';
import { serviceError } from './sessions.js';
import type { DocumentStore } from './db.js';
import {
  calculatePortfolioPnl,
  createPortfolioPnlFillReader,
  type PnlFill,
} from './portfolio-pnl.js';
import type { WalletActivity } from './portfolio-wallet-activity.js';
import { freshPnlMarkMs, type createPortfolioPnlMarkReader } from './portfolio-pnl-marks.js';
import { calculateCrossMarketPortfolioPnl } from './portfolio-pnl-cross-market.js';

export type PortfolioPrice = { symbol: string; price: number; asOf: number };
type ManagerPortfolio = {
  owner: string;
  managerId: string;
  available: {
    SUI: bigint;
    DBUSDC: bigint;
    DEEP: bigint;
    DBUSDT?: bigint;
    WAL?: bigint;
    DBTC?: bigint;
  };
  locked: {
    SUI: bigint;
    DBUSDC: bigint;
    DEEP: bigint;
    DBUSDT?: bigint;
    WAL?: bigint;
    DBTC?: bigint;
  };
  settled: {
    SUI: bigint;
    DBUSDC: bigint;
    DEEP: bigint;
    DBUSDT?: bigint;
    WAL?: bigint;
    DBTC?: bigint;
  };
};
export type PortfolioDependencies = {
  loadPortfolio?: (owner: string) => Promise<PortfolioWallet>;
  loadPortfolioPrices?: () => Promise<PortfolioPrice[]>;
  loadPnlFills?: (manager: string) => Promise<{ fills: PnlFill[]; mayBeTruncated: boolean }>;
  loadWalletActivity?: (
    owner: string,
    managerIds: readonly string[],
  ) => Promise<{ transactions: WalletActivity[]; mayBeTruncated: boolean }>;
  loadManagerPortfolio?: (owner: string, manager: string) => Promise<ManagerPortfolio>;
  loadPnlPoolPortfolios?: (owner: string, manager: string) => Promise<ManagerPortfolio[]>;
  loadPnlMarks?: ReturnType<typeof createPortfolioPnlMarkReader>;
};
async function hasMatchingWalletSession(
  request: import('fastify').FastifyRequest,
  owner: string,
  store: DocumentStore | undefined,
  now: () => number,
) {
  const token = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('whaledex_wallet='))
    ?.slice('whaledex_wallet='.length);
  const session =
    store && token && /^[a-f0-9]{64}$/.test(token)
      ? await store.get<{ address: string; expiresAt: number; revoked: boolean }>(
          'wallet_sessions',
          token,
        )
      : null;
  return Boolean(
    session && !session.revoked && session.expiresAt > now() && session.address === owner,
  );
}
export function registerPortfolio(
  app: FastifyInstance,
  {
    loadPortfolio,
    loadPortfolioPrices,
    loadPnlFills,
    loadWalletActivity,
    loadManagerPortfolio,
    loadPnlPoolPortfolios,
    loadPnlMarks,
    store,
    now = Date.now,
  }: PortfolioDependencies & { store?: DocumentStore; now?: () => number },
) {
  app.get('/v1/portfolio', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { address } = parseBody(
      z.object({ address: z.string().regex(/^0x[a-f0-9]{64}$/) }),
      request.query,
    );
    if (!loadPortfolio) throw serviceError(503, 'Portfolio provider unavailable');
    let wallet: PortfolioWallet;
    try {
      wallet = portfolioWalletSchema.parse(await loadPortfolio(address));
      if (wallet.owner !== address) throw new Error('Mismatched owner');
      if (wallet.updatedAt > now() || wallet.updatedAt < now() - 300000)
        throw new Error('Stale wallet');
    } catch {
      throw serviceError(503, 'Portfolio provider unavailable');
    }
    const prices = loadPortfolioPrices ? await loadPortfolioPrices().catch(() => []) : [];
    const observedAt = now();
    const freshPrices = new Map(
      prices
        .filter(
          (price) =>
            Number.isFinite(price.price) &&
            price.price > 0 &&
            price.asOf <= observedAt &&
            price.asOf >= observedAt - 300000,
        )
        .map((price) => [price.symbol, price]),
    );
    freshPrices.set('DBUSDC', { symbol: 'DBUSDC', price: 1, asOf: observedAt });
    const valuedAssets = wallet.balances.filter((coin) => BigInt(coin.raw) > 0n);
    const missingPrices: NonNullable<PortfolioWallet['valuation']>['missingPrices'] = [];
    let partialValue = 0;
    let valuedCount = 0;
    let valuationAsOf = observedAt;
    for (const coin of valuedAssets) {
      const price = freshPrices.get(coin.symbol);
      if (!price) {
        missingPrices.push({ symbol: coin.symbol, raw: coin.raw, decimals: coin.decimals });
        continue;
      }
      const raw = BigInt(coin.raw);
      const scale = 10n ** BigInt(coin.decimals);
      const amount = Number(raw / scale) + Number(raw % scale) / Number(scale);
      const value = amount * price.price;
      if (!Number.isFinite(value) || !Number.isFinite(partialValue + value)) {
        missingPrices.push({ symbol: coin.symbol, raw: coin.raw, decimals: coin.decimals });
        continue;
      }
      partialValue += value;
      valuedCount++;
      valuationAsOf = Math.min(valuationAsOf, price.asOf);
    }
    const valuation: NonNullable<PortfolioWallet['valuation']> = {
      quote: 'DBUSDC',
      asOf: valuationAsOf,
      partialValue,
      valuedAssets: valuedCount,
      totalAssets: valuedAssets.length,
      missingPrices,
    };

    // Wallet reads and current valuation remain useful while history storage is unavailable.
    if (store) {
      try {
        if (await hasMatchingWalletSession(request, address, store, now)) {
          const snapshot: PortfolioHistory['snapshots'][number] = {
            time: observedAt,
            value: missingPrices.length ? null : partialValue,
            partialValue,
            valuedAssets: valuedCount,
            totalAssets: valuedAssets.length,
            missingPrices: missingPrices.map((coin) => coin.symbol),
            source: 'observed',
          };
          await store.update(
            'portfolio_history',
            address,
            { snapshots: [] as PortfolioHistory['snapshots'] },
            (state) => {
              state.snapshots = [
                ...state.snapshots.filter(
                  (point) =>
                    Math.floor(point.time / 86400000) !== Math.floor(observedAt / 86400000),
                ),
                snapshot,
              ]
                .sort((a, b) => a.time - b.time)
                .slice(-366);
            },
          );
        }
      } catch {
        // History is optional; never fail the live wallet read because persistence is down.
      }
    }
    return { ...wallet, valuation };
  });
  app.get('/v1/portfolio/history', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { address, days } = parseBody(
      z.object({
        address: z.string().regex(/^0x[a-f0-9]{64}$/),
        days: z.coerce.number().int().min(1).max(366).default(30),
      }),
      request.query,
    );
    if (!store) throw serviceError(503, 'Portfolio history storage unavailable');
    if (!(await hasMatchingWalletSession(request, address, store, now)))
      throw serviceError(401, 'Matching wallet session required');
    const history = await store.get<{ snapshots: PortfolioHistory['snapshots'] }>(
      'portfolio_history',
      address,
    );
    const snapshots = (history?.snapshots ?? []).filter(
      (point) => point.time >= now() - days * 86400000,
    );
    return portfolioHistorySchema.parse({
      owner: address,
      scope: 'supported-wallet-tokens',
      quote: 'DBUSDC',
      requestedDays: days,
      recordedDays: snapshots.length,
      complete: snapshots.length >= days && snapshots.every((point) => point.value !== null),
      pnl: null,
      snapshots,
    });
  });
  app.get('/v1/portfolio/pnl', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const query = parseBody(
      z.object({
        address: z.string().regex(/^0x[a-f0-9]{64}$/),
        manager: z.string().regex(/^0x[a-f0-9]{64}$/),
      }),
      request.query,
    );
    if (!store || !loadManagerPortfolio) throw serviceError(503, 'Portfolio PnL unavailable');
    if (!(await hasMatchingWalletSession(request, query.address, store, now)))
      throw serviceError(401, 'Matching wallet session required');
    const loadFills = loadPnlFills ?? createPortfolioPnlFillReader();
    try {
      const [portfolio, observed, prices, observedActivity, poolPortfolios] = await Promise.all([
        loadManagerPortfolio(query.address, query.manager),
        loadFills(query.manager),
        loadPortfolioPrices?.().catch(() => []) ?? Promise.resolve([]),
        loadWalletActivity?.(query.address, [query.manager]).catch(() => null) ??
          Promise.resolve(null),
        loadPnlPoolPortfolios?.(query.address, query.manager).catch(() => null) ??
          Promise.resolve(null),
      ]);
      if (portfolio.owner !== query.address || portfolio.managerId !== query.manager)
        throw new Error('Mismatched balance manager');
      const assets = ['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC'] as const;
      const pooledPortfolio =
        poolPortfolios?.length === 7 &&
        poolPortfolios.every(
          (item) =>
            item.owner === query.address &&
            item.managerId === query.manager &&
            assets.every((asset) => item.available[asset] === poolPortfolios[0]!.available[asset]),
        )
          ? {
              ...poolPortfolios[0]!,
              locked: Object.fromEntries(
                assets.map((asset) => [
                  asset,
                  poolPortfolios.reduce((sum, item) => sum + (item.locked[asset] ?? 0n), 0n),
                ]),
              ) as ManagerPortfolio['locked'],
              settled: Object.fromEntries(
                assets.map((asset) => [
                  asset,
                  poolPortfolios.reduce((sum, item) => sum + (item.settled[asset] ?? 0n), 0n),
                ]),
              ) as ManagerPortfolio['settled'],
            }
          : null;
      const completePoolPortfolio = pooledPortfolio;
      const stored = await store.update(
        'portfolio_pnl_ledger',
        query.address + ':' + query.manager,
        {
          fills: [] as PnlFill[],
          mayBeTruncated: false,
          activities: [] as WalletActivity[],
          activityMayBeTruncated: false,
        },
        (state) => {
          state.activities ??= [];
          state.activityMayBeTruncated ??= false;
          const merged = new Map(state.fills.map((fill) => [fill.id, fill]));
          for (const fill of observed.fills) merged.set(fill.id, fill);
          state.fills = [...merged.values()].sort(
            (a, b) => a.time - b.time || a.id.localeCompare(b.id),
          );
          state.mayBeTruncated ||= observed.mayBeTruncated;
          if (observedActivity) {
            const activities = new Map(state.activities.map((item) => [item.digest, item]));
            for (const activity of observedActivity.transactions)
              activities.set(activity.digest, activity);
            state.activities = [...activities.values()]
              .sort((a, b) => a.time - b.time || a.digest.localeCompare(b.digest))
              .slice(-730);
            state.activityMayBeTruncated ||= observedActivity.mayBeTruncated;
          }
          return structuredClone(state);
        },
      );
      const suiPrice =
        prices.find(
          (price) =>
            price.symbol === 'SUI' &&
            price.price > 0 &&
            price.asOf <= now() &&
            price.asOf >= now() - 300000,
        )?.price ?? null;
      const balanceSource = completePoolPortfolio ?? portfolio;
      const balances = Object.fromEntries(
        assets.map((asset) => [
          asset,
          (balanceSource.available[asset] ?? 0n) +
            (balanceSource.locked[asset] ?? 0n) +
            (balanceSource.settled[asset] ?? 0n),
        ]),
      ) as Record<(typeof assets)[number], bigint>;
      const pnl = calculatePortfolioPnl({
        fills: stored.fills,
        balances,
        suiPrice,
        mayBeTruncated: stored.mayBeTruncated,
        activity: observedActivity
          ? {
              available: true,
              mayBeTruncated: stored.activityMayBeTruncated,
              observedActivity: stored.activities.length,
              managerTransfers: stored.activities.filter(
                (transaction) =>
                  transaction.kind === 'manager-transfer' &&
                  transaction.managerId === query.manager,
              ),
              walletSwaps: stored.activities.filter((transaction) => transaction.kind === 'swap')
                .length,
              externalTransfers: stored.activities.filter(
                (transaction) => transaction.kind === 'external-transfer',
              ).length,
              unclassifiedActivity: stored.activities.filter(
                (transaction) => transaction.kind === 'unclassified',
              ).length,
              walletGasSuiRaw: String(
                stored.activities.reduce(
                  (total, activity) => total + BigInt(activity.gasSuiRaw),
                  0n,
                ),
              ),
            }
          : undefined,
      });
      const snapshotAt = now();
      let scope = 'balance-manager:SUI_DBUSDC';
      let result: typeof pnl & { realizedSeries?: { time: number; value: number }[] } = pnl;
      let estimate: ReturnType<typeof portfolioPnlSchema.parse>['estimate'];
      if (completePoolPortfolio && loadPnlMarks) {
        const transfers = stored.activities.filter(
          (activity) =>
            activity.kind === 'manager-transfer' &&
            activity.managerId === query.manager &&
            ['SUI', 'DEEP', 'DBUSDT', 'WAL', 'DBTC'].some(
              (asset) =>
                BigInt(activity.deltas[asset as keyof typeof activity.deltas] ?? '0') !== 0n,
            ),
        );
        const { marks } = await loadPnlMarks([
          ...new Set([...stored.fills, ...transfers].map(({ time }) => time)),
          snapshotAt,
        ]);
        const freshMarks = new Map(
          [...marks].map(([at, mark]) => [
            at,
            {
              ...mark,
              suiPriceE9:
                mark.suiAsOf !== null && at - mark.suiAsOf <= freshPnlMarkMs
                  ? mark.suiPriceE9
                  : null,
              deepPriceE9:
                mark.deepAsOf !== null && at - mark.deepAsOf <= freshPnlMarkMs
                  ? mark.deepPriceE9
                  : null,
              pricesE9: Object.fromEntries(
                Object.entries(mark.pricesE9 ?? {}).filter(([asset]) => {
                  const seenAt = mark.pricesAsOf?.[asset as keyof typeof mark.pricesAsOf];
                  return seenAt !== undefined && at - seenAt <= freshPnlMarkMs;
                }),
              ),
            },
          ]),
        );
        const netBalances = balances;
        const inputs = {
          fills: stored.fills,
          balances: netBalances,
          snapshotAt,
          mayBeTruncated: stored.mayBeTruncated,
        };
        const cross = calculateCrossMarketPortfolioPnl({
          ...inputs,
          marks: freshMarks,
          inventoryMovementUncertain: transfers.length > 0,
        });
        result = { ...cross, coverage: { ...pnl.coverage, ...cross.coverage } };
        if (cross.realized === null || cross.unrealized === null || cross.currentValue === null) {
          const indicative = calculateCrossMarketPortfolioPnl({
            ...inputs,
            marks,
            transfers,
            inventoryMovementUncertain: !observedActivity || stored.activityMayBeTruncated,
          });
          const latestMark = marks.get(snapshotAt);
          if (
            indicative.realized !== null ||
            indicative.unrealized !== null ||
            indicative.currentValue !== null
          ) {
            estimate = {
              realized: indicative.realized,
              unrealized: indicative.unrealized,
              currentValue: indicative.currentValue,
              suiAsOf: latestMark?.suiAsOf ?? null,
              deepAsOf: latestMark?.deepAsOf ?? null,
              usesTransferBasis: transfers.length > 0,
            };
          }
        }
        scope = 'balance-manager:spot';
      }
      return portfolioPnlSchema.parse({
        owner: query.address,
        managerId: query.manager,
        network: 'testnet',
        quote: 'DBUSDC',
        scope,
        updatedAt: snapshotAt,
        ...result,
        estimate,
      });
    } catch {
      throw serviceError(503, 'Portfolio PnL unavailable');
    }
  });
}
