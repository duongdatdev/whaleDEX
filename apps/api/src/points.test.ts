import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';
it('awards sandbox check-in once per UTC day across restarts', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store, now: () => 100 });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0];
  const request = {
    method: 'POST' as const,
    url: '/v1/demo/points/checkin',
    headers: { cookie, origin: 'http://localhost:3000' },
  };
  expect((await app.inject(request)).json().total).toBe(225);
  expect((await app.inject(request)).json().total).toBe(225);
  await app.close();
  const restarted = buildApp({}, undefined, { store, now: () => 101 });
  expect(
    (await restarted.inject({ url: '/v1/demo/points', headers: { cookie } })).json().total,
  ).toBe(225);
  await restarted.close();
});

it('keeps ledger reads read-only', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const sessionId = cookie.slice('whaledex_demo='.length);
  expect((await app.inject({ url: '/v1/demo/points', headers: { cookie } })).statusCode).toBe(200);
  expect(await store.get('demo_points', sessionId)).toBeNull();
  await app.close();
});
