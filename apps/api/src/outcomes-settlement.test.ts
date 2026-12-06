import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';
it('settles only from fixtures once and locks the settled ticket across restart', async () => {
  let time = 100;
  const store = createTestStore();
  const app = buildApp({}, undefined, { store, now: () => time });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const headers = { cookie, origin: 'http://localhost:3000' };
  const mutate = (action: string, payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/v1/demo/outcomes/' + action, headers, payload });
  expect((await mutate('settle', { marketId: 'price' })).statusCode).toBe(409);
  await mutate('pick', { marketId: 'price', side: false });
  expect((await mutate('settle', { marketId: 'price', result: false })).statusCode).toBe(400);
  expect((await mutate('settle', { marketId: 'price' })).json().tickets[0]).toMatchObject({
    status: 'settled',
    settledAt: 100,
    result: true,
    correct: false,
  });
  time += 100;
  expect((await mutate('settle', { marketId: 'price' })).json().tickets[0].settledAt).toBe(100);
  expect((await mutate('cancel', { marketId: 'price' })).statusCode).toBe(409);
  expect((await mutate('pick', { marketId: 'price', side: true })).statusCode).toBe(409);
  await app.close();
  const restarted = buildApp({}, undefined, { store, now: () => time });
  expect(
    (await restarted.inject({ url: '/v1/demo/outcomes', headers })).json().tickets[0].settledAt,
  ).toBe(100);
  await restarted.close();
});
