import type { FastifyInstance } from 'fastify';
import {
  DemoError,
  initialState,
  requireDependencies,
  stakingState,
  type DemoDependencies,
} from './store.js';
export const demoValidators = [
  {
    id: 'validator-a',
    name: 'Validator A',
    stake: 4500000,
    uptime: '99,98%',
    apr: '2,91%',
    commission: '2%',
  },
  {
    id: 'validator-b',
    name: 'Validator B',
    stake: 3100000,
    uptime: '99,91%',
    apr: '2,85%',
    commission: '3%',
  },
];
export function registerDemoStakingRoutes(app: FastifyInstance, dependencies?: DemoDependencies) {
  app.get('/v1/demo/staking/validators', async (_request, reply) =>
    reply
      .header('Cache-Control', 'no-store')
      .send({ mode: 'demo', source: 'sandbox fixtures', validators: demoValidators }),
  );
  app.get('/v1/demo/staking/positions', async (request, reply) => {
    try {
      const deps = requireDependencies(dependencies);
      const session = await deps.sessions.resolveDemoSession(request, reply);
      return reply
        .header('Cache-Control', 'no-store')
        .send(
          await deps.store.update('account-demo', session, initialState(), (state) => ({
            mode: 'demo',
            unit: 'hundredths',
            ...stakingState(state),
          })),
        );
    } catch (error) {
      return reply
        .code(error instanceof DemoError ? error.status : 503)
        .send({ code: error instanceof DemoError ? error.code : 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
}
