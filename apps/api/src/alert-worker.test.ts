import { expect, it, vi } from 'vitest';
import type { ApplicationAlert } from '@whaledex/shared';
import { createAlertWorker } from './alert-worker.js';
import { createTestStore } from './test-store.js';

it('commits hit and one event atomically and does not repeat after restart', async () => {
  const store = createTestStore();
  await store.update('alert_registry', 'sessions', { ids: ['a'] }, () => undefined);
  await store.update(
    'alerts',
    'a',
    { alerts: [{ id: 'one', direction: 'above', target: 2, createdAt: 100 }] },
    () => undefined,
  );
  const loadTrades = async () => [
    { id: 'old', time: 99, price: 10 },
    { id: 'later', time: 250, price: 3 },
    { id: 'hit', time: 200, price: 2.1 },
    { id: 'hit', time: 200, price: 2.1 },
    { id: 'future', time: 400, price: 9 },
  ];
  await createAlertWorker({ store, loadTrades, now: () => 300 }).tick();
  await createAlertWorker({ store, loadTrades, now: () => 301 }).tick();
  const state = await store.get<{ alerts: { hit: { time: number } }[]; events: unknown[] }>(
    'alerts',
    'a',
  );
  expect(state?.alerts[0]?.hit.time).toBe(200);
  expect(state?.events).toHaveLength(1);
});
it('keeps state unchanged on provider errors and resumes on next poll', async () => {
  const store = createTestStore();
  await store.update('alert_registry', 'sessions', { ids: ['a'] }, () => undefined);
  await store.update(
    'alerts',
    'a',
    { alerts: [{ id: 'open', direction: 'above', target: 2, createdAt: 100 }] },
    () => undefined,
  );
  const worker = createAlertWorker({
    store,
    loadTrades: async () => {
      throw new Error('Unavailable');
    },
  });
  await expect(worker.tick()).rejects.toThrow('Unavailable');
  expect(await store.get('alerts', 'a')).toMatchObject({ alerts: [{ id: 'open' }] });
  expect(await store.get('alert_worker_state', 'SUI_DBUSDC')).toMatchObject({
    gap: { from: 100 },
  });
  await expect(worker.tick()).rejects.toThrow('Unavailable');
});

it('skips trade loading without open alerts and prunes old alert events', async () => {
  const store = createTestStore();
  const time = 40 * 86400000;
  const events = Array.from({ length: 501 }, (_, index) => ({
    id: `event-${index}`,
    alertId: `alert-${index}`,
    tradeId: `trade-${index}`,
    time: index === 0 ? 0 : time - 86400000,
    price: 2,
  }));
  await store.update('alert_registry', 'sessions', { ids: ['inactive', 'empty'] }, () => undefined);
  await store.update(
    'alerts',
    'inactive',
    { alerts: [] as ApplicationAlert[], events },
    (state) => {
      state.alerts.push({
        id: 'hit',
        direction: 'above',
        target: 2,
        createdAt: 0,
        hit: { time: 1, price: 2 },
      });
    },
  );
  await store.update('alerts', 'empty', { alerts: [], events: [] }, () => undefined);
  const loadTrades = vi.fn(async () => []);
  await createAlertWorker({ store, loadTrades, now: () => time }).tick();
  expect(loadTrades).not.toHaveBeenCalled();
  const state = await store.get<{ events: { time: number }[] }>('alerts', 'inactive');
  expect(state?.events).toHaveLength(500);
  expect(state?.events.every((event) => event.time >= time - 30 * 86400000)).toBe(true);
});

it('stores an overlapping durable cursor and deduplicates late trades after restart', async () => {
  const store = createTestStore();
  await store.update('alert_registry', 'sessions', { ids: ['a'] }, () => undefined);
  await store.update(
    'alerts',
    'a',
    { alerts: [{ id: 'one', direction: 'above', target: 2, createdAt: 100_000 }] },
    () => undefined,
  );
  await store.update('alert_worker_state', 'SUI_DBUSDC', { cursorAt: 200_000 }, () => undefined);
  const loadTrades = vi.fn(async ({ from, to }: { from: number; to: number }) => {
    expect({ from, to }).toEqual({ from: 140_000, to: 300_000 });
    return {
      trades: [{ id: 'late', time: 250_000, price: 2.1 }],
      cursorAt: to,
      complete: true,
    };
  });

  await createAlertWorker({ store, loadTrades, now: () => 300_000 }).tick();
  await createAlertWorker({ store, loadTrades: async () => [], now: () => 301_000 }).tick();
  expect(loadTrades).toHaveBeenCalledTimes(1);
  expect(await store.get('alert_worker_state', 'SUI_DBUSDC')).toMatchObject({
    cursorAt: 300_000,
    lastCheckedAt: 300_000,
  });
  expect(await store.get<{ events: unknown[] }>('alerts', 'a')).toMatchObject({
    events: [{ tradeId: 'late' }],
  });
});

it('holds its cursor at an incomplete page and retries the reported gap', async () => {
  const store = createTestStore();
  await store.update('alert_registry', 'sessions', { ids: ['a'] }, () => undefined);
  await store.update(
    'alerts',
    'a',
    { alerts: [{ id: 'one', direction: 'above', target: 3, createdAt: 100 }] },
    () => undefined,
  );
  const loadTrades = vi
    .fn()
    .mockResolvedValueOnce({
      trades: [{ id: 'earlier', time: 150, price: 2 }],
      cursorAt: 200,
      complete: false,
      gap: { from: 200, to: 300 },
    })
    .mockImplementationOnce(async ({ from, to }: { from: number; to: number }) => {
      expect({ from, to }).toEqual({ from: 200, to: 400 });
      return { trades: [{ id: 'hit', time: 250, price: 4 }], cursorAt: to, complete: true };
    });
  const worker = createAlertWorker({ store, loadTrades, now: () => 300 });

  await worker.tick();
  expect(await store.get('alert_worker_state', 'SUI_DBUSDC')).toMatchObject({
    cursorAt: 200,
    gap: { from: 200, to: 300 },
  });
  await createAlertWorker({ store, loadTrades, now: () => 400 }).tick();
  expect(await store.get('alert_worker_state', 'SUI_DBUSDC')).toMatchObject({
    cursorAt: 400,
    lastCheckedAt: 400,
  });
  expect(await store.get('alert_worker_state', 'SUI_DBUSDC')).not.toHaveProperty('gap');
  expect(await store.get<{ alerts: { hit?: { time: number } }[] }>('alerts', 'a')).toMatchObject({
    alerts: [{ hit: { time: 250 } }],
  });
});

it('does not let a slower worker overwrite a newer cursor with an old gap', async () => {
  const store = createTestStore();
  await store.update('alert_registry', 'sessions', { ids: ['a'] }, () => undefined);
  await store.update(
    'alerts',
    'a',
    { alerts: [{ id: 'one', direction: 'above', target: 3, createdAt: 100 }] },
    () => undefined,
  );
  let finishOld!: (result: {
    trades: [];
    cursorAt: number;
    complete: boolean;
    gap: { from: number; to: number };
  }) => void;
  let oldStarted!: () => void;
  const oldWorker = createAlertWorker({
    store,
    now: () => 300,
    loadTrades: () =>
      new Promise((resolve) => {
        finishOld = resolve;
        oldStarted();
      }),
  });
  const started = new Promise<void>((resolve) => {
    oldStarted = resolve;
  });
  const pendingOld = oldWorker.tick();
  await started;

  await createAlertWorker({
    store,
    now: () => 400,
    loadTrades: async ({ to }) => ({ trades: [], cursorAt: to, complete: true }),
  }).tick();
  finishOld({ trades: [], cursorAt: 200, complete: false, gap: { from: 200, to: 300 } });
  await pendingOld;

  expect(await store.get('alert_worker_state', 'SUI_DBUSDC')).toMatchObject({
    cursorAt: 400,
    lastCheckedAt: 400,
  });
  expect(await store.get<{ gap?: unknown }>('alert_worker_state', 'SUI_DBUSDC')).not.toHaveProperty(
    'gap',
  );
});
