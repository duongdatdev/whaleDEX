import { accountDemoResponseSchema } from '@whaledex/shared';
import { registerDemoEarnRoutes } from './earn.js';
import { registerDemoStakingRoutes } from './staking.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import {
  once,
  DemoError,
  initialState,
  readDemo,
  requireDependencies,
  type DemoDependencies,
} from './store.js';
export function registerDemoAccountRoutes(app: FastifyInstance, dependencies?: DemoDependencies) {
  app.addHook('preSerialization', async (request, reply, payload) => {
    if (reply.statusCode >= 400) return payload;
    const path = request.url.split('?')[0];
    if (!path?.startsWith('/v1/demo/')) return payload;
    const schema = accountDemoResponseSchema(path.slice('/v1/demo/'.length), request.method);
    if (!schema) return payload;
    const result = schema.safeParse(payload);
    if (!result.success) {
      reply.code(503);
      return { code: 'INVALID_DEMO_STATE' };
    }
    return result.data;
  });
  registerDemoStakingRoutes(app, dependencies);
  registerDemoEarnRoutes(app, dependencies);
  app.post('/v1/demo/subaccounts/transfers', async (request, reply) => {
    const body = z
      .object({
        requestId: z.uuid(),
        source: z.string().min(1).max(64),
        destination: z.string().min(1).max(64),
        amount: z.number().int().positive().max(1000000000),
      })
      .strict()
      .safeParse(request.body);
    if (!body.success) return reply.code(400).send({ code: 'INVALID_TRANSFER' });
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
          const source = state.accounts.find((row) => row.id === body.data.source),
            destination = state.accounts.find((row) => row.id === body.data.destination);
          if (!source || !destination || source === destination)
            throw new DemoError('INVALID_TRANSFER');
          if (source.balance < body.data.amount) throw new DemoError('INSUFFICIENT_BALANCE');
          if (!Number.isSafeInteger(destination.balance + body.data.amount))
            throw new DemoError('BALANCE_OVERFLOW');
          source.balance -= body.data.amount;
          destination.balance += body.data.amount;
          return { mode: 'demo', accounts: structuredClone(state.accounts) };
        }),
      );
      return reply.send(result);
    } catch (error) {
      return reply
        .code(error instanceof DemoError ? error.status : 503)
        .send({ code: error instanceof DemoError ? error.code : 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
  app.get('/v1/demo/subaccounts', async (request, reply) => {
    try {
      const deps = requireDependencies(dependencies);
      const session = await deps.sessions.resolveDemoSession(request, reply);
      return reply.header('Cache-Control', 'no-store').send(await readDemo(deps, session));
    } catch (error) {
      return reply
        .code(error instanceof DemoError ? error.status : 503)
        .send({ code: error instanceof DemoError ? error.code : 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
  app.post('/v1/demo/subaccounts', async (request, reply) => {
    const body = z
      .object({ name: z.string().trim().min(1).max(32) })
      .strict()
      .safeParse(request.body);
    if (!body.success) return reply.code(400).send({ code: 'INVALID_SUBACCOUNT' });
    try {
      const deps = requireDependencies(dependencies);
      try {
        deps.sessions.requireSameOrigin(request);
      } catch {
        throw new DemoError('ORIGIN_REJECTED', 403);
      }
      const session = await deps.sessions.resolveDemoSession(request, reply);
      const result = await deps.store.update('account-demo', session, initialState(), (state) => {
        if (state.accounts.length >= 20) throw new DemoError('SUBACCOUNT_LIMIT');
        if (
          state.accounts.some(
            (row) => row.name.toLocaleLowerCase('vi') === body.data.name.toLocaleLowerCase('vi'),
          )
        )
          throw new DemoError('DUPLICATE_NAME');
        const account = { id: randomUUID(), name: body.data.name, balance: 0 };
        state.accounts.push(account);
        return { mode: 'demo', account };
      });
      return reply.code(201).send(result);
    } catch (error) {
      return reply
        .code(error instanceof DemoError ? error.status : 503)
        .send({ code: error instanceof DemoError ? error.code : 'DEMO_STORAGE_UNAVAILABLE' });
    }
  });
}
