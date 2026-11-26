import { expect, it } from 'vitest';
import { buildApp } from '../app.js';
import type { DocumentStore } from './store.js';
export function fixture() {
  const rows = new Map<string, unknown>();
  let queue = Promise.resolve();
  const store: DocumentStore = {
    async get<T>(ns: string, id: string) {
      return structuredClone(rows.get(ns + id) ?? null) as T | null;
    },
    async update(ns, id, initial, mutate) {
      let result: unknown;
      const next = queue.then(() => {
        const state = structuredClone(rows.get(ns + id) ?? initial) as typeof initial;
        result = mutate(state);
        rows.set(ns + id, state);
      });
      queue = next.catch(() => {});
      await next;
      return structuredClone(result) as ReturnType<typeof mutate>;
    },
  };
  return {
    store,
    sessions: {
      resolveDemoSession: async (request: { headers: { cookie?: string } }) =>
        request.headers.cookie ?? 'demo-a',
      requireSameOrigin(request: { headers: { origin?: string } }) {
        if (request.headers.origin !== 'http://localhost:3000') throw new Error('Forbidden');
      },
    },
  };
}
it('persists created subaccounts and isolates demo sessions', async () => {
  const deps = fixture();
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: deps });
  const created = await app.inject({
    method: 'POST',
    url: '/v1/demo/subaccounts',
    headers: { origin: 'http://localhost:3000' },
    payload: { name: 'New' },
  });
  expect(created.statusCode).toBe(201);
  expect((await app.inject('/v1/demo/subaccounts')).json().accounts).toHaveLength(3);
  expect(
    (await app.inject({ url: '/v1/demo/subaccounts', headers: { cookie: 'demo-b' } })).json()
      .accounts,
  ).toHaveLength(2);
  await app.close();
});
it('fails explicitly when persistent demo storage is unconfigured', async () => {
  const app = buildApp();
  expect((await app.inject('/v1/demo/subaccounts')).statusCode).toBe(503);
  await app.close();
});
