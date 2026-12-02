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
