import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';
it('persists one ticket per market and supports isolated edits and cancellation', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store, now: () => 100 });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const headers = { cookie, origin: 'http://localhost:3000' };
  const pick = (side: boolean) =>
    app.inject({
      method: 'POST',
      url: '/v1/demo/outcomes/pick',
      headers,
      payload: { marketId: 'price', side },
    });
  await pick(true);
  await pick(false);
  await app.close();
  const restarted = buildApp({}, undefined, { store, now: () => 101 });
  const response = (await restarted.inject({ url: '/v1/demo/outcomes', headers })).json();
  expect(response.tickets).toMatchObject([{ marketId: 'price', side: false, status: 'open' }]);
  expect((await restarted.inject('/v1/demo/outcomes')).json().tickets).toEqual([]);
  expect(
    (
      await restarted.inject({
        method: 'POST',
        url: '/v1/demo/outcomes/cancel',
        headers,
        payload: { marketId: 'price' },
      })
    ).json().tickets,
  ).toEqual([]);
  await restarted.close();
});
