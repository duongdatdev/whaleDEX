import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { once, type DemoState } from './store.js';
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
  app.post('/v1/demo/staking/operations', async (request, reply) => {
    const body = z
      .object({
        requestId: z.uuid(),
        validator: z.enum(['validator-a', 'validator-b']),
        action: z.enum(['delegate', 'withdraw']),
        amount: z.number().int().positive().max(1000000000),
      })
      .strict()
      .safeParse(request.body);
    if (!body.success) return reply.code(400).send({ code: 'INVALID_STAKING_OPERATION' });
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
          const staking = stakingState(state);
          const index = body.data.validator === 'validator-a' ? 0 : 1;
          const amount = body.data.amount;
          if (body.data.action === 'delegate') {
            if (amount > staking.wallet) throw new DemoError('INSUFFICIENT_BALANCE');
            staking.wallet -= amount;
            staking.stakes[index]! += amount;
          } else {
            if (amount > staking.stakes[index]!) throw new DemoError('INSUFFICIENT_STAKE');
            staking.stakes[index]! -= amount;
            staking.wallet += amount;
          }
          const entry = {
            id: randomUUID(),
            name: demoValidators[index]!.name,
            action: body.data.action === 'delegate' ? 'Ủy quyền' : 'Hủy ủy quyền',
            amount,
            time: Date.now(),
          };
          staking.entries.unshift(entry);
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
  app.get('/v1/demo/staking/history', async (request, reply) => {
    try {
      const deps = requireDependencies(dependencies);
      const session = await deps.sessions.resolveDemoSession(request, reply);
      const state = (await deps.store.get<DemoState>('account-demo', session)) ?? initialState();
      return reply.header('Cache-Control', 'no-store').send({
        mode: 'demo',
        entries: stakingState(state).entries.slice(0, 100),
        bounds: { limit: 100, mayBeTruncated: stakingState(state).entries.length > 100 },
      });
    } catch {
      return reply.code(503).send({ code: 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
  app.get('/v1/demo/staking/validators', async (_request, reply) =>
    reply
      .header('Cache-Control', 'no-store')
      .send({ mode: 'demo', source: 'sandbox fixtures', validators: demoValidators }),
  );
  app.get('/v1/demo/staking/positions', async (request, reply) => {
    try {
      const deps = requireDependencies(dependencies);
      const session = await deps.sessions.resolveDemoSession(request, reply);
      return reply.header('Cache-Control', 'no-store').send({
        mode: 'demo',
        unit: 'hundredths',
        ...stakingState(
          (await deps.store.get<DemoState>('account-demo', session)) ?? initialState(),
        ),
      });
    } catch (error) {
      return reply
        .code(error instanceof DemoError ? error.status : 503)
        .send({ code: error instanceof DemoError ? error.code : 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
}
