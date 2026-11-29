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

it('binds the empty live ledger and daily check-in to the verified wallet', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store, now: () => 123 });
  const token = 'c'.repeat(64);
  const address = '0x' + 'a'.repeat(64);
  const other = '0x' + 'b'.repeat(64);
  await store.update('wallet_sessions', token, { address, expiresAt: 500 }, () => undefined);
  const headers = { cookie: `whaledex_wallet=${token}`, origin: 'http://localhost:3000' };
  expect((await app.inject(`/v1/points?address=${address}`)).statusCode).toBe(401);
  expect((await app.inject({ url: `/v1/points?address=${other}`, headers })).statusCode).toBe(403);
  expect((await app.inject({ url: `/v1/points?address=${address}`, headers })).json()).toEqual({
    mode: 'wallet',
    total: 0,
    entries: [],
    canCheckIn: true,
  });
  const request = {
    method: 'POST' as const,
    url: `/v1/points/checkin?address=${address}`,
    headers,
  };
  expect(
    (await app.inject({ ...request, headers: { ...headers, origin: 'https://example.org' } }))
      .statusCode,
  ).toBe(403);
  expect((await app.inject(request)).json()).toMatchObject({ total: 10, canCheckIn: false });
  expect((await app.inject(request)).json()).toMatchObject({ total: 10, canCheckIn: false });
  await app.close();
});
