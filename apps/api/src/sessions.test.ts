import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';

it('keeps demo sessions isolated and survives application reconstruction', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store });
  const first = await app.inject('/v1/demo/session');
  const cookie = String(first.headers['set-cookie']).split(';')[0];
  expect(cookie).toMatch(/^whaledex_demo=[a-f0-9]{64}$/);
  expect(first.headers['set-cookie']).toContain('HttpOnly');
  await app.close();
  const restarted = buildApp({}, undefined, { store });
  const returning = await restarted.inject({ url: '/v1/demo/session', headers: { cookie } });
  expect(returning.headers['set-cookie']).toBeUndefined();
  const another = await restarted.inject('/v1/demo/session');
  expect(another.headers['set-cookie']).not.toBe(first.headers['set-cookie']);
  await restarted.close();
});

it('fails closed without persistent storage', async () => {
  const app = buildApp();
  expect((await app.inject('/v1/demo/session')).statusCode).toBe(503);
  await app.close();
});
