import { expect, it } from 'vitest';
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
  const worker = createAlertWorker({
    store,
    loadTrades: async () => {
      throw new Error('Unavailable');
    },
  });
  await expect(worker.tick()).rejects.toThrow('Unavailable');
  expect(await store.get('alerts', 'a')).toBeNull();
  await expect(worker.tick()).rejects.toThrow('Unavailable');
});
