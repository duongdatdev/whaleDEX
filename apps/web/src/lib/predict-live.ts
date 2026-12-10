import {
  PredictClient,
  getConfig,
  getDeployment,
  snapStrike,
  type ActiveMarket,
} from '@mysten/deepbook-v3/predict';
import type { ClientWithCoreApi } from '@mysten/sui/client';

export const PREDICT_NETWORK = 'testnet' as const;
export const MIN_MARKET_LIFETIME_MS = 30_000;

const TESTNET_ETH_UNDERLYING = {
  symbol: 'ETH',
  propbookUnderlyingId: 2,
  pythFeed: '0x0fecc87531e32a221c8c7f7876661374918de0fd0eca610f1ca996246537bca4',
  blockScholesValueStore: '0x0bdf3bde174059bbfc8c3f182d4313e801f4d4c63c0cde85aac5e00a56d6d0ba',
  blockScholesSviStore: '0x4caa9167f0d4e7fe1053bfbf8aca791edea8bfabafbaaab75824054910cdb31c',
} as const;

export type PredictUnderlying = 'BTC' | 'ETH';

export type PredictBoard = {
  id: string;
  underlying?: PredictUnderlying;
  expiryMs: bigint;
  tickSize: number;
  admissionTickSize: number;
  referencePrice: number;
  strike: number;
  nav: number;
  up: number;
  down: number;
  mintPaused: boolean;
};

export type PredictMarketDetail = Omit<PredictBoard, 'referencePrice' | 'up' | 'down'> & {
  referencePrice: number | null;
  up: number | null;
  down: number | null;
  accepting: boolean;
};

type ResolvedPredictBoard = PredictBoard & { underlying: PredictUnderlying };

export function createPredictClient(client: ClientWithCoreApi) {
  const deployment = getDeployment(PREDICT_NETWORK);
  if (deployment.deployment !== 'deepbook-predict-testnet') {
    throw new Error(`Unexpected Predict deployment: ${deployment.deployment}`);
  }
  const config = getConfig(PREDICT_NETWORK);
  return new PredictClient({
    network: PREDICT_NETWORK,
    client,
    config: {
      ...config,
      underlyings: { ...config.underlyings, ETH: TESTNET_ETH_UNDERLYING },
    },
  });
}

export async function loadPredictBoards(
  client: PredictClient,
  suiClient: ClientWithCoreApi,
  now = Date.now(),
): Promise<PredictBoard[]> {
  const markets = await client.read.markets();
  const eligible = markets.filter((market) => isActivePredictMarket(market, now));
  if (eligible.length === 0) return [];

  const marketObjects = await suiClient.core.getObjects({
    objectIds: eligible.map(({ id }) => id),
    include: { json: true },
  });
  const underlyingByPropbookId = new Map<number, PredictUnderlying>();
  for (const symbol of ['BTC', 'ETH'] as const) {
    const underlying = client.cfg.underlyings[symbol];
    if (underlying?.symbol === symbol) {
      underlyingByPropbookId.set(underlying.propbookUnderlyingId, symbol);
    }
  }
  const underlyingByMarketId = new Map<string, PredictUnderlying>();
  for (const object of marketObjects.objects) {
    if (!('objectId' in object) || !object.json) continue;
    const propbookUnderlyingId = object.json.propbook_underlying_id;
    if (typeof propbookUnderlyingId !== 'number' || !Number.isInteger(propbookUnderlyingId))
      continue;
    const underlying = underlyingByPropbookId.get(propbookUnderlyingId);
    if (underlying) underlyingByMarketId.set(object.objectId, underlying);
  }

  const boards = await Promise.all(
    eligible.map(async (market) => {
      const underlying = underlyingByMarketId.get(market.id);
      if (!underlying) return null;
      const coordinates = {
        underlying,
        expiryMs: market.expiryMs,
        marketId: market.id,
      };
      try {
        const summary = await client.read.market({ underlying, expiryMs: market.expiryMs });
        if (!summary || summary.id !== market.id || summary.referencePrice === null) return null;
        const strike = snapStrike(summary.referencePrice, summary.admissionTickSize);
        const odds = await client.read.price({ ...coordinates, strike });
        return {
          id: summary.id,
          underlying,
          expiryMs: summary.expiryMs,
          tickSize: summary.tickSize,
          admissionTickSize: summary.admissionTickSize,
          referencePrice: summary.referencePrice,
          strike,
          nav: summary.nav,
          up: odds.up,
          down: odds.down,
          mintPaused: summary.mintPaused,
        } satisfies PredictBoard;
      } catch (error) {
        // Keep a stale or mismatched feed from taking down boards that have valid live pricing.
        if (
          typeof error === 'object' &&
          error !== null &&
          'abortName' in error &&
          error.abortName === 'EWrongPythFeed'
        ) {
          return null;
        }
        throw error;
      }
    }),
  );

  return boards
    .filter((board): board is ResolvedPredictBoard => board !== null)
    .sort((a, b) => (a.expiryMs < b.expiryMs ? -1 : a.expiryMs > b.expiryMs ? 1 : 0));
}

export async function loadPredictMarketDetail(
  client: PredictClient,
  descriptor: {
    id: string;
    underlying: PredictUnderlying;
    expiryMs: bigint;
    strike: number;
  },
  now = Date.now(),
): Promise<PredictMarketDetail | null> {
  const { id, underlying, expiryMs, strike } = descriptor;
  if (!Number.isFinite(strike) || strike <= 0) return null;
  const market = await client.read.market({ underlying, expiryMs });
  if (!market || market.id !== id || market.expiryMs !== expiryMs) return null;
  try {
    if (snapStrike(strike, market.admissionTickSize) !== strike) return null;
  } catch {
    return null;
  }

  const accepting = !market.mintPaused && Number(market.expiryMs) - now >= MIN_MARKET_LIFETIME_MS;
  const detail: PredictMarketDetail = {
    id: market.id,
    underlying,
    expiryMs: market.expiryMs,
    tickSize: market.tickSize,
    admissionTickSize: market.admissionTickSize,
    referencePrice: market.referencePrice,
    strike,
    nav: market.nav,
    mintPaused: market.mintPaused,
    up: null,
    down: null,
    accepting,
  };
  if (!accepting) return detail;

  try {
    const price = await client.read.price({ underlying, expiryMs, marketId: id, strike });
    if (
      Number.isFinite(price.up) &&
      price.up >= 0 &&
      price.up <= 1 &&
      Number.isFinite(price.down) &&
      price.down >= 0 &&
      price.down <= 1
    ) {
      return { ...detail, up: price.up, down: price.down };
    }
  } catch {
    return detail;
  }
  return detail;
}

export function parsePredictAmount(value: string): number | null {
  if (!/^\d+(?:[.,]\d{1,6})?$/.test(value)) return null;
  const amount = Number(value.replace(',', '.'));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function isActivePredictMarket(market: ActiveMarket, now: number): boolean {
  return (
    !market.mintPaused &&
    market.referencePrice !== null &&
    Number(market.expiryMs) - now >= MIN_MARKET_LIFETIME_MS
  );
}
