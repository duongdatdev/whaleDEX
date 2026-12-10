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
