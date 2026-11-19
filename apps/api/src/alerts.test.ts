import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';

it('persists alerts across app restarts and isolates cookie namespaces', async () => {
  const store = createTestStore();
  const app = buildApp({}, undefined, { store, now: () => 123 });
  const first = await app.inject({
    method: 'POST',
    url: '/v1/alerts',
    headers: { origin: 'http://localhost:3000' },
    payload: { direction: 'above', target: 2 },
  });
  expect(first.statusCode).toBe(200);
  const cookie = String(first.headers['set-cookie']).split(';')[0];
  const id = first.json().alerts[0].id;
  await app.close();
  const restarted = buildApp({}, undefined, { store, now: () => 124 });
  expect(
    (await restarted.inject({ url: '/v1/alerts', headers: { cookie } })).json().alerts,
  ).toHaveLength(1);
  expect((await restarted.inject('/v1/alerts')).json().alerts).toEqual([]);
  expect(
    (
      await restarted.inject({
        method: 'POST',
        url: '/v1/alerts',
        headers: { cookie, origin: 'http://localhost:3000' },
        payload: { direction: 'above', target: -1 },
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await restarted.inject({
        method: 'DELETE',
        url: `/v1/alerts/${id}`,
        headers: { cookie, origin: 'http://localhost:3000' },
      })
    ).json().alerts,
  ).toEqual([]);
  await restarted.close();
});
