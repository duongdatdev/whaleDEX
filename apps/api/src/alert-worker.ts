import { z } from 'zod';
import type { DocumentStore } from './db.js';
import type { AlertsState } from './alerts.js';

const tradesSchema = z.array(
  z.object({
    id: z.string(),
    time: z.number().nonnegative(),
    price: z.number().finite().positive(),
  }),
);
export type AlertTrade = z.infer<typeof tradesSchema>[number];
export type AlertEvent = {
  id: string;
  alertId: string;
  tradeId: string;
  time: number;
  price: number;
};
type WorkerState = AlertsState & { events?: AlertEvent[]; lastCheckedAt?: number };

export function createAlertWorker({
  store,
  loadTrades,
  now = Date.now,
}: {
  store: DocumentStore;
  loadTrades: () => Promise<AlertTrade[]>;
  now?: () => number;
}) {
  let running = false;
  return {
    async tick() {
      if (running) return;
      running = true;
      try {
        const registry = await store.get<{ ids: string[] }>('alert_registry', 'sessions');
        const sessions: string[] = [];
        const cutoff = now() - 30 * 86400000;
        for (const session of registry?.ids ?? []) {
          const state = await store.get<WorkerState>('alerts', session);
          if (!state) continue;
          if (
            (state.events ?? []).length > 500 ||
            (state.events ?? []).some((event) => event.time < cutoff)
          ) {
            await store.update<WorkerState, void>(
              'alerts',
              session,
              { alerts: [], events: [] },
              (current) => {
                current.events = (current.events ?? [])
                  .filter((event) => event.time >= cutoff)
                  .slice(-500);
              },
            );
          }
          if (state.alerts.some((alert) => !alert.hit)) sessions.push(session);
        }
        if (!sessions.length) return;
        const seen = new Set<string>();
        const trades = tradesSchema
          .parse(await loadTrades())
          .filter((trade) => {
            if (trade.time > now() || seen.has(trade.id)) return false;
            seen.add(trade.id);
            return true;
          })
          .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
        if (!trades.length) return;
        for (const session of sessions) {
          await store.update<WorkerState, void>(
            'alerts',
            session,
            { alerts: [], events: [] },
            (state) => {
              state.events = (state.events ?? [])
                .filter((event) => event.time >= cutoff)
                .slice(-500);
              for (const alert of state.alerts) {
                if (alert.hit) continue;
                const trade = trades.find(
                  (trade) =>
                    trade.time >= alert.createdAt &&
                    (alert.direction === 'above'
                      ? trade.price >= alert.target
                      : trade.price <= alert.target),
                );
                if (!trade) continue;
                alert.hit = { time: trade.time, price: trade.price };
                state.events.push({
                  id: `alert:${alert.id}`,
                  alertId: alert.id,
                  tradeId: trade.id,
                  time: trade.time,
                  price: trade.price,
                });
              }
              state.lastCheckedAt = now();
            },
          );
        }
      } finally {
        running = false;
      }
    },
  };
}
