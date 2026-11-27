import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';

it('retries the same claim after restart without double debit or duplicate receipt', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store, now: () => 100 });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const id = cookie.split('=')[1]!;
  await store.update(
    'demo_referrals',
    'registry',
    { codes: {}, accounts: { [id]: { appliedCode: null, available: 8, claimed: 0 } } },
    () => undefined,
  );
  const request = {
    method: 'POST' as const,
    url: '/v1/demo/referrals/claim',
    headers: { cookie, origin: 'http://localhost:3000' },
    payload: { idempotencyKey: randomUUID() },
  };
  const first = (await app.inject(request)).json();
  expect(first).toMatchObject({ available: 0, claimed: 8 });
  await app.close();
  const restarted = buildApp({}, undefined, { store, now: () => 101 });
  const retry = (await restarted.inject(request)).json();
  expect(retry.claims).toEqual(first.claims);
  expect(retry.claimed).toBe(8);
  expect(
    (await restarted.inject({ ...request, payload: { idempotencyKey: randomUUID() } })).statusCode,
  ).toBe(409);
  await restarted.close();
});
