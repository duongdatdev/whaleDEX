import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import {
  DemoError,
  initialState,
  readDemo,
  requireDependencies,
  type DemoDependencies,
} from './store.js';
export function registerDemoAccountRoutes(app: FastifyInstance, dependencies?: DemoDependencies) {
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
