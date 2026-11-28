import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';
it('keeps referral reads read-only', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  expect((await app.inject({ url: '/v1/demo/referrals', headers: { cookie } })).statusCode).toBe(
    200,
  );
  expect(await store.get('demo_referrals', 'registry')).toBeNull();
  await app.close();
});

it('creates codes, rejects self-referral and applies once across isolated sessions', async () => {
  const app = buildApp({}, undefined, { store: createTestStore() });
  const cookie = async () =>
    String((await app.inject('/v1/demo/session')).headers['set-cookie']).split(';')[0]!;
  const alice = await cookie(),
    bob = await cookie();
  const mutate = (who: string, action: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/demo/referrals/' + action,
      headers: { cookie: who, origin: 'http://localhost:3000' },
      payload: { code: 'ALICE-TEST' },
    });
  expect((await mutate(alice, 'create')).statusCode).toBe(200);
  expect((await mutate(alice, 'apply')).statusCode).toBe(409);
  expect((await mutate(bob, 'create')).statusCode).toBe(409);
  expect((await mutate(bob, 'apply')).statusCode).toBe(200);
  await mutate(bob, 'apply');
  expect(
    (await app.inject({ url: '/v1/demo/referrals', headers: { cookie: alice } })).json().available,
  ).toBe(4);
  await app.close();
});
