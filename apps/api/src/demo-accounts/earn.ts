import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { availableEarn, moveEarn, type EarnAction } from '@whaledex/shared';
import { once, DemoError } from './store.js';
import type { FastifyInstance } from 'fastify';
import { demoSuiPrice, demoLoanToValue, demoLiquidationThreshold } from '@whaledex/shared';
import {
  earnState,
  initialState,
  requireDependencies,
  type DemoDependencies,
  type DemoState,
} from './store.js';
export function registerDemoEarnRoutes(app: FastifyInstance, dependencies?: DemoDependencies) {
  app.post('/v1/demo/earn/operations', async (request, reply) => {
    const body = z
      .object({
        requestId: z.uuid(),
        action: z.enum(['supply', 'withdraw', 'borrow', 'repay']),
        asset: z.enum(['SUI', 'DBUSDC']),
        amount: z.number().int().positive().max(1000000000),
      })
      .strict()
      .safeParse(request.body);
    if (!body.success) return reply.code(400).send({ code: 'INVALID_EARN_OPERATION' });
    try {
      const deps = requireDependencies(dependencies);
      try {
        deps.sessions.requireSameOrigin(request);
      } catch {
        throw new DemoError('ORIGIN_REJECTED', 403);
      }
      const session = await deps.sessions.resolveDemoSession(request, reply);
      const result = await deps.store.update('account-demo', session, initialState(), (state) =>
        once(state, body.data.requestId, body.data, () => {
          const earn = earnState(state);
          const action: EarnAction = (
            { supply: 'Cung cấp', withdraw: 'Rút', borrow: 'Vay', repay: 'Trả nợ' } as const
          )[body.data.action];
          if (body.data.amount > availableEarn(earn.position, action, body.data.asset))
            throw new DemoError('EARN_LIMIT_EXCEEDED');
          const next = moveEarn(earn.position, action, body.data.asset, body.data.amount);
          if (next === earn.position) throw new DemoError('INVALID_EARN_OPERATION');
          earn.position = next;
          const entry = {
            id: randomUUID(),
            action,
            asset: body.data.asset,
            amount: body.data.amount,
            time: new Date().toISOString(),
          };
          earn.entries.unshift(entry);
          return { mode: 'demo', entry };
        }),
      );
      return reply.send(result);
    } catch (error) {
      return reply
        .code(error instanceof DemoError ? error.status : 503)
        .send({ code: error instanceof DemoError ? error.code : 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
  app.get('/v1/demo/earn/markets', async (_request, reply) =>
    reply.header('Cache-Control', 'no-store').send({
      mode: 'demo',
      source: 'sandbox fixtures',
      unit: 'hundredths',
      markets: [
        { asset: 'SUI', price: demoSuiPrice, supplyApy: 0, borrowEnabled: false },
        { asset: 'DBUSDC', price: 1, supplyApy: 3.2, borrowApy: 5, borrowEnabled: true },
      ],
      loanToValue: demoLoanToValue,
      liquidationThreshold: demoLiquidationThreshold,
    }),
  );
  app.get('/v1/demo/earn/positions', async (request, reply) => {
    try {
      const deps = requireDependencies(dependencies);
      const session = await deps.sessions.resolveDemoSession(request, reply);
      const state = (await deps.store.get<DemoState>('account-demo', session)) ?? initialState();
      return reply
        .header('Cache-Control', 'no-store')
        .send({ mode: 'demo', unit: 'hundredths', ...earnState(state) });
    } catch {
      return reply.code(503).send({ code: 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
}
