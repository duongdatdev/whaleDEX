import {
  portfolioWalletSchema,
  portfolioHistorySchema,
  type PortfolioWallet,
  type PortfolioHistory,
} from '@whaledex/shared';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { parseBody } from './wallet-session.js';
import { serviceError } from './sessions.js';
import type { DocumentStore } from './db.js';

export type PortfolioPrice = { symbol: string; price: number; asOf: number };
export type PortfolioDependencies = {
  loadPortfolio?: (owner: string) => Promise<PortfolioWallet>;
  loadPortfolioPrices?: () => Promise<PortfolioPrice[]>;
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
    try {
      const wallet = portfolioWalletSchema.parse(await loadPortfolio(address));
      if (wallet.owner !== address) throw new Error('Mismatched owner');
      if (wallet.updatedAt > now() || wallet.updatedAt < now() - 300000)
        throw new Error('Stale wallet');
      if (store && (await hasMatchingWalletSession(request, address, store, now))) {
        const prices = loadPortfolioPrices ? await loadPortfolioPrices().catch(() => []) : [];
        let value = 0;
        const missingPrices: string[] = [];
        for (const coin of wallet.balances) {
          if (BigInt(coin.raw) === 0n) continue;
          const price =
            coin.symbol === 'DBUSDC'
              ? 1
              : prices.find(
                  (price) =>
                    price.symbol === coin.symbol &&
                    Number.isFinite(price.price) &&
                    price.price > 0 &&
                    price.asOf <= now() &&
                    price.asOf >= now() - 300000,
                )?.price;
          if (price === undefined || BigInt(coin.raw) > BigInt(Number.MAX_SAFE_INTEGER)) {
            missingPrices.push(coin.symbol);
            continue;
          }
          value += (Number(coin.raw) / 10 ** coin.decimals) * price;
        }
        const snapshot = {
          time: now(),
          value: missingPrices.length || !Number.isFinite(value) ? null : value,
          missingPrices,
          source: 'observed' as const,
        };
        await store.update(
          'portfolio_history',
          address,
          { snapshots: [] as PortfolioHistory['snapshots'] },
          (state) => {
            state.snapshots = [
              ...state.snapshots.filter(
                (point) => Math.floor(point.time / 86400000) !== Math.floor(now() / 86400000),
              ),
              snapshot,
            ]
              .sort((a, b) => a.time - b.time)
              .slice(-366);
          },
        );
      }
      return wallet;
    } catch {
      throw serviceError(503, 'Portfolio provider unavailable');
    }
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
}
