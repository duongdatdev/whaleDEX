import {
  accountManagersSchema,
  verifiedManagerSchema,
  accountWalletSchema,
  accountPortfolioSchema,
  accountOrdersSchema,
  accountHistoryMarketSchema,
  type AccountHistoryMarket,
} from '@whaledex/shared';
import { createHistoryReader, historyBounds, normalizeAccountHistory } from './history.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import {
  ManagerOwnershipError,
  readBalanceManagerPortfolio,
  readOpenOrders,
  readWalletBalances,
  findOwnedBalanceManagers,
  verifyBalanceManager,
  type VerifiedBalanceManager,
} from './chain.js';
export const address = z
  .string()
  .regex(/^0x[a-fA-F0-9]{1,64}$/)
  .transform((value) => normalizeSuiAddress(value));
const marketQuery = z.object({ market: accountHistoryMarketSchema.default('SUI_DBUSDC') }).strict();
export interface AccountReader {
  openOrders?(
    owner: string,
    manager: string,
    market?: AccountHistoryMarket,
  ): Promise<Awaited<ReturnType<typeof readOpenOrders>>>;
  portfolio?(
    owner: string,
    manager: string,
    market?: AccountHistoryMarket,
  ): Promise<Awaited<ReturnType<typeof readBalanceManagerPortfolio>>>;
  wallet?(owner: string): Promise<Awaited<ReturnType<typeof readWalletBalances>>>;
  managers(owner: string): Promise<VerifiedBalanceManager[]>;
  verify(owner: string, manager: string): Promise<VerifiedBalanceManager>;
}
export function createAccountReader(
  client = new SuiGrpcClient({
    network: 'testnet',
    baseUrl: 'https://fullnode.testnet.sui.io:443',
  }),
): AccountReader {
  return {
    openOrders: (owner, manager, market) => readOpenOrders(client, owner, manager, market),
    portfolio: (owner, manager, market) =>
      readBalanceManagerPortfolio(client, owner, manager, market),
    wallet: (owner) => readWalletBalances(client, owner),
    managers: (owner) => findOwnedBalanceManagers(client, owner),
    verify: (owner, manager) => verifyBalanceManager(client, owner, manager),
  };
}
export function registerAccountRoutes(
  app: FastifyInstance,
  reader: AccountReader = createAccountReader(),
  history = createHistoryReader(),
) {
  app.get('/v1/accounts/:owner/managers/:manager/fills', async (request, reply) => {
    const parsed = z.object({ owner: address, manager: address }).safeParse(request.params);
    const query = marketQuery
      .extend({ page: z.coerce.number().int().min(1).max(5).default(1) })
      .safeParse(request.query);
    if (!parsed.success || !query.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      await reader.verify(parsed.data.owner, parsed.data.manager);
      const [maker, taker] = await Promise.all([
        history(parsed.data.manager, 'maker', query.data.market),
        history(parsed.data.manager, 'taker', query.data.market),
      ]);
      const rows = normalizeAccountHistory(parsed.data.manager, [], maker, taker).fills;
      const offset = (query.data.page - 1) * 20;
      return reply.header('Cache-Control', 'no-store').send({
        fills: rows.slice(offset, offset + 20),
        page: query.data.page,
        nextPage: offset + 20 < rows.length ? query.data.page + 1 : null,
        bounds: historyBounds,
        updatedAt: Date.now(),
      });
    } catch (error) {
      if (error instanceof ManagerOwnershipError)
        return reply.code(403).send({ code: 'MANAGER_NOT_OWNED' });
      return reply.code(503).send({ code: 'HISTORY_SOURCE_UNAVAILABLE' });
    }
  });
  app.get('/v1/accounts/:owner/managers/:manager/history', async (request, reply) => {
    const parsed = z.object({ owner: address, manager: address }).safeParse(request.params);
    const query = marketQuery.safeParse(request.query);
    if (!parsed.success || !query.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      await reader.verify(parsed.data.owner, parsed.data.manager);
      const rows = await history(parsed.data.manager, 'orders', query.data.market);
      return reply.header('Cache-Control', 'no-store').send({
        ...normalizeAccountHistory(parsed.data.manager, rows, [], []),
        bounds: historyBounds,
        updatedAt: Date.now(),
      });
    } catch (error) {
      if (error instanceof ManagerOwnershipError)
        return reply.code(403).send({ code: 'MANAGER_NOT_OWNED' });
      return reply.code(503).send({ code: 'HISTORY_SOURCE_UNAVAILABLE' });
    }
  });
  app.get('/v1/accounts/:owner/managers/:manager/orders', async (request, reply) => {
    const parsed = z.object({ owner: address, manager: address }).safeParse(request.params);
    const query = marketQuery.safeParse(request.query);
    if (!parsed.success || !query.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      if (!reader.openOrders) throw new Error('Unavailable');
      const orders = await reader.openOrders(
        parsed.data.owner,
        parsed.data.manager,
        query.data.market,
      );
      return reply.header('Cache-Control', 'no-store').send(
        accountOrdersSchema.parse({
          network: 'testnet',
          updatedAt: Date.now(),
          orders: JSON.parse(
            JSON.stringify(orders, (_, value) =>
              typeof value === 'bigint' ? value.toString() : value,
            ),
          ),
        }),
      );
    } catch (error) {
      if (error instanceof ManagerOwnershipError)
        return reply.code(403).send({ code: 'MANAGER_NOT_OWNED' });
      return reply.code(503).send({ code: 'ACCOUNT_SOURCE_UNAVAILABLE' });
    }
  });
  app.get('/v1/accounts/:owner/managers/:manager/balances', async (request, reply) => {
    const parsed = z.object({ owner: address, manager: address }).safeParse(request.params);
    const query = marketQuery.safeParse(request.query);
    if (!parsed.success || !query.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      if (!reader.portfolio) throw new Error('Unavailable');
      const snapshot = await reader.portfolio(
        parsed.data.owner,
        parsed.data.manager,
        query.data.market,
      );
      return reply
        .header('Cache-Control', 'no-store')
        .send(
          accountPortfolioSchema.parse(
            JSON.parse(
              JSON.stringify(snapshot, (_, value) =>
                typeof value === 'bigint' ? value.toString() : value,
              ),
            ),
          ),
        );
    } catch (error) {
      if (error instanceof ManagerOwnershipError)
        return reply.code(403).send({ code: 'MANAGER_NOT_OWNED' });
      return reply.code(503).send({ code: 'ACCOUNT_SOURCE_UNAVAILABLE' });
    }
  });
  app.get('/v1/accounts/:owner/balances', async (request, reply) => {
    const parsed = z.object({ owner: address }).safeParse(request.params);
    if (!parsed.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      if (!reader.wallet) throw new Error('Unavailable');
      return reply
        .header('Cache-Control', 'no-store')
        .send(accountWalletSchema.parse(await reader.wallet(parsed.data.owner)));
    } catch {
      return reply.code(503).send({ code: 'ACCOUNT_SOURCE_UNAVAILABLE' });
    }
  });
  app.get('/v1/accounts/:owner/managers', async (request, reply) => {
    const parsed = z.object({ owner: address }).safeParse(request.params);
    if (!parsed.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      return reply.header('Cache-Control', 'no-store').send(
        accountManagersSchema.parse({
          network: 'testnet',
          managers: await reader.managers(parsed.data.owner),
        }),
      );
    } catch {
      return reply.code(503).send({ code: 'ACCOUNT_SOURCE_UNAVAILABLE' });
    }
  });
  app.get('/v1/accounts/:owner/managers/:manager', async (request, reply) => {
    const parsed = z.object({ owner: address, manager: address }).safeParse(request.params);
    if (!parsed.success) return reply.code(400).send({ code: 'INVALID_ACCOUNT' });
    try {
      return reply
        .header('Cache-Control', 'no-store')
        .send(
          verifiedManagerSchema.parse(await reader.verify(parsed.data.owner, parsed.data.manager)),
        );
    } catch (error) {
      if (error instanceof ManagerOwnershipError)
        return reply.code(403).send({ code: 'MANAGER_NOT_OWNED' });
      return reply.code(503).send({ code: 'MANAGER_UNVERIFIED' });
    }
  });
}
