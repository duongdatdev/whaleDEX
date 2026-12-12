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
  expect(first.statusCode, first.body).toBe(200);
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

it('imports validated legacy alerts idempotently and preserves hit history', async () => {
  const app = buildApp({}, undefined, { store: createTestStore(), now: () => 500 });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const headers = { cookie, origin: 'http://localhost:3000' };
  const legacy = [
    {
      id: '47773f32-dc99-4696-a4ab-e7c385f62900',
      direction: 'above',
      target: 2,
      createdAt: 100,
      hit: { time: 200, price: 2.1 },
    },
  ];
  const first = await app.inject({
    method: 'POST',
    url: '/v1/alerts/import',
    headers,
    payload: [...legacy, ...legacy],
  });
  const second = await app.inject({
    method: 'POST',
    url: '/v1/alerts/import',
    headers,
    payload: legacy,
  });
  expect(first.statusCode, first.body).toBe(200);
  expect(second.json().alerts).toEqual(first.json().alerts);
  expect(first.json().alerts).toHaveLength(1);
  expect(first.json().alerts[0]).toMatchObject({ createdAt: 100, hit: { time: 200 } });
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/v1/alerts/import',
        headers,
        payload: Array(101).fill(legacy[0]),
      })
    ).statusCode,
  ).toBe(400);
  await app.inject({ method: 'DELETE', url: '/v1/alerts/' + legacy[0]!.id, headers });
  const replay = await app.inject({
    method: 'POST',
    url: '/v1/alerts/import',
    headers,
    payload: legacy,
  });
  expect(replay.json().alerts).toEqual([]);
  await app.close();
});

it('reports successful alert checks, delays and unresolved feed gaps', async () => {
  const store = createTestStore();
  let now = 50_000;
  const app = buildApp({}, undefined, { store, now: () => now });
  const session = await app.inject('/v1/demo/session');
  const cookie = String(session.headers['set-cookie']).split(';')[0]!;
  const url = '/v1/alerts/status';

  type TestFeed = {
    cursorAt?: number;
    lastCheckedAt?: number;
    gap?: { from: number; to: number };
  };
  await store.update<TestFeed, void>(
    'alert_worker_state',
    'SUI_DBUSDC',
    { cursorAt: 40_000, lastCheckedAt: 40_000 },
    () => undefined,
  );
  const current = await app.inject({ url, headers: { cookie } });
  expect(current.json()).toMatchObject({ status: 'current', cursorAt: 40_000 });

  now = 90_001;
  expect((await app.inject({ url, headers: { cookie } })).json()).toMatchObject({
    status: 'delayed',
    lastCheckedAt: 40_000,
  });

  await store.update<TestFeed, void>(
    'alert_worker_state',
    'SUI_DBUSDC',
    { cursorAt: 40_000, lastCheckedAt: 40_000 },
    (state) => {
      state.gap = { from: 30_000, to: 90_000 };
    },
  );
  expect((await app.inject({ url, headers: { cookie } })).json()).toMatchObject({
    status: 'gap',
    gap: { from: 30_000, to: 90_000 },
  });
  await app.close();
});
