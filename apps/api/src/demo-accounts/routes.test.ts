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

it('serializes transfers and replays idempotent requests without creating money', async () => {
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: fixture() });
  const payload = {
    requestId: 'ad43e59a-89e4-41b9-ab1a-e03104164fda',
    source: 'TK-01',
    destination: 'TK-02',
    amount: 70000,
  };
  const send = (body = payload) =>
    app.inject({
      method: 'POST',
      url: '/v1/demo/subaccounts/transfers',
      headers: { origin: 'http://localhost:3000' },
      payload: body,
    });
  const results = await Promise.all(Array.from({ length: 12 }, () => send()));
  expect(results.every((r) => r.statusCode === 200)).toBe(true);
  const accounts = (await app.inject('/v1/demo/subaccounts')).json().accounts;
  expect(accounts.map((a: { balance: number }) => a.balance)).toEqual([30000, 95000]);
  expect((await send({ ...payload, amount: 1 })).statusCode).toBe(409);
  expect(
    (await send({ ...payload, requestId: 'ad43e59a-89e4-41b9-ab1a-e03104164fdb' })).statusCode,
  ).toBe(409);
  await app.close();
});

it('labels sandbox validators and initializes persisted staking balances', async () => {
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: fixture() });
  const validators = (await app.inject('/v1/demo/staking/validators')).json();
  expect(validators.mode).toBe('demo');
  expect(validators.source).toBe('sandbox fixtures');
  const position = (await app.inject('/v1/demo/staking/positions')).json();
  expect(position.stakes).toEqual([1200, 0]);
  expect(position.wallet).toBe(10000);
  await app.close();
});

it('persists idempotent staking operations with bounded history and rejects overdraw', async () => {
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: fixture() });
  const payload = {
    requestId: 'ad43e59a-89e4-41b9-ab1a-e03104164fdc',
    validator: 'validator-a',
    action: 'delegate',
    amount: 1000,
  };
  const send = (data: Record<string, unknown>) =>
    app.inject({
      method: 'POST',
      url: '/v1/demo/staking/operations',
      headers: { origin: 'http://localhost:3000' },
      payload: data,
    });
  expect((await send(payload)).statusCode).toBe(200);
  expect((await send(payload)).statusCode).toBe(200);
  const state = (await app.inject('/v1/demo/staking/positions')).json();
  expect(state.wallet).toBe(9000);
  expect(state.stakes).toEqual([2200, 0]);
  expect((await app.inject('/v1/demo/staking/history')).json().entries).toHaveLength(1);
  expect(
    (
      await send({
        ...payload,
        requestId: 'ad43e59a-89e4-41b9-ab1a-e03104164fdd',
        action: 'withdraw',
        amount: 3000,
      })
    ).statusCode,
  ).toBe(409);
  await app.close();
});

it('serves explicit sandbox Earn markets and isolated initial positions', async () => {
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: fixture() });
  expect((await app.inject('/v1/demo/earn/markets')).json().mode).toBe('demo');
  const result = (await app.inject('/v1/demo/earn/positions')).json();
  expect(result.position.wallet.DBUSDC).toBe(25000);
  expect(result.unit).toBe('hundredths');
  await app.close();
});

it('executes all four Earn actions and preserves limits and idempotency', async () => {
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: fixture() });
  let sequence = 0;
  const send = (action: string, asset: string, amount: number, id?: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/demo/earn/operations',
      headers: { origin: 'http://localhost:3000' },
      payload: {
        requestId: id ?? 'ad43e59a-89e4-41b9-ab1a-' + String(++sequence).padStart(12, '0'),
        action,
        asset,
        amount,
      },
    });
  expect((await send('supply', 'SUI', 1000)).statusCode).toBe(200);
  expect((await send('withdraw', 'DBUSDC', 1000)).statusCode).toBe(200);
  const key = 'ad43e59a-89e4-41b9-ab1a-000000000123';
  expect((await send('borrow', 'DBUSDC', 1000, key)).statusCode).toBe(200);
  expect((await send('borrow', 'DBUSDC', 1000, key)).statusCode).toBe(200);
  expect((await send('repay', 'DBUSDC', 1000)).statusCode).toBe(200);
  const state = (await app.inject('/v1/demo/earn/positions')).json();
  expect(state.position.debt).toBe(20000);
  expect(state.entries).toHaveLength(4);
  expect((await send('borrow', 'SUI', 1)).statusCode).toBe(409);
  expect((await send('withdraw', 'SUI', 21000)).statusCode).toBe(409);
  expect((await send('repay', 'DBUSDC', 99999999)).statusCode).toBe(409);
  expect((await send('supply', 'SUI', 1.5)).statusCode).toBe(400);
  await app.close();
});

it('rejects cross-origin writes and never leaks one demo session into staking or Earn in another', async () => {
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: fixture() });
  const request = {
    method: 'POST' as const,
    url: '/v1/demo/earn/operations',
    payload: {
      requestId: 'ad43e59a-89e4-41b9-ab1a-000000000991',
      action: 'supply',
      asset: 'SUI',
      amount: 1000,
    },
  };
  expect(
    (await app.inject({ ...request, headers: { origin: 'https://evil.example' } })).statusCode,
  ).toBe(403);
  expect(
    (await app.inject({ ...request, headers: { origin: 'http://localhost:3000' } })).statusCode,
  ).toBe(200);
  expect(
    (await app.inject({ url: '/v1/demo/earn/positions', headers: { cookie: 'demo-b' } })).json()
      .position.wallet.SUI,
  ).toBe(10000);
  expect((await app.inject('/v1/demo/earn/positions')).json().position.wallet.SUI).toBe(9000);
  await app.close();
});
it('returns storage unavailable errors rather than initial balances on storage failure', async () => {
  const deps = fixture();
  deps.store.get = async () => {
    throw new Error('postgres://credential');
  };
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { demoAccounts: deps });
  for (const path of ['subaccounts', 'staking/positions', 'earn/positions']) {
    const response = await app.inject('/v1/demo/' + path);
    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('credential');
  }
  await app.close();
});
