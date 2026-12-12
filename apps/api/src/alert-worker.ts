import { z } from 'zod';
import type { DocumentStore } from './db.js';
import type { AlertsState } from './alerts.js';
import type { AlertTradeRange, AlertTradeRangeResult } from './market-trades.js';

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
export type AlertFeedCursor = {
  cursorAt?: number;
  lastAttemptAt?: number;
  lastCheckedAt?: number;
  gap?: { from: number; to: number };
};
export const alertFeedCursorId = 'SUI_DBUSDC';
const overlapMs = 60_000;

export function createAlertWorker({
  store,
  loadTrades,
  now = Date.now,
}: {
  store: DocumentStore;
  loadTrades: (range: AlertTradeRange) => Promise<AlertTrade[] | AlertTradeRangeResult>;
  now?: () => number;
}) {
  let running = false;
  return {
    async tick() {
      if (running) return;
      running = true;
      try {
        const registry = await store.get<{ ids: string[] }>('alert_registry', 'sessions');
        const registryIds = [...new Set(registry?.ids ?? [])];
        const cutoff = now() - 30 * 86400000;
        const states = store.getMany
          ? await store.getMany<WorkerState>('alerts', registryIds, {
              alertsNeedingWorkBefore: cutoff,
            })
          : new Map(
              await Promise.all(
                registryIds.map(
                  async (session) =>
                    [session, await store.get<WorkerState>('alerts', session)] as const,
                ),
              ),
            );
        const sessions: string[] = [];
        const pruneCandidates: string[] = [];
        let earliestAlert = Number.POSITIVE_INFINITY;
        for (const session of registryIds) {
          const state = states.get(session);
          if (!state) continue;
          if (
            (state.events ?? []).length > 500 ||
            (state.events ?? []).some((event) => event.time < cutoff)
          )
            pruneCandidates.push(session);
          const openAlerts = state.alerts.filter((alert) => !alert.hit);
          if (openAlerts.length) {
            sessions.push(session);
            for (const alert of openAlerts)
              earliestAlert = Math.min(earliestAlert, alert.createdAt);
          }
        }
        const pruneSession = (session: string) =>
          store.update<WorkerState, void>(
            'alerts',
            session,
            { alerts: [], events: [] },
            (current) => {
              current.events = (current.events ?? [])
                .filter((event) => event.time >= cutoff)
                .slice(-500);
            },
          );
        if (!sessions.length) {
          await Promise.all(pruneCandidates.map(pruneSession));
          return;
        }
        const feed =
          (await store.get<AlertFeedCursor>('alert_worker_state', alertFeedCursorId)) ?? {};
        const startedAt = now();
        const from =
          feed.gap?.from ?? Math.max(earliestAlert, (feed.cursorAt ?? earliestAlert) - overlapMs);
        const to = startedAt;
        await store.update<AlertFeedCursor, void>(
          'alert_worker_state',
          alertFeedCursorId,
          {},
          (state) => {
            state.lastAttemptAt = startedAt;
          },
        );
        let result: AlertTrade[] | AlertTradeRangeResult;
        try {
          result = await loadTrades({ from, to });
        } catch (error) {
          await store.update<AlertFeedCursor, void>(
            'alert_worker_state',
            alertFeedCursorId,
            {},
            (state) => {
              const stillCurrent =
                state.cursorAt === feed.cursorAt &&
                state.gap?.from === feed.gap?.from &&
                state.gap?.to === feed.gap?.to;
              if (stillCurrent) state.gap = { from, to };
            },
          );
          throw error;
        }
        const batch: AlertTradeRangeResult = Array.isArray(result)
          ? { trades: result, cursorAt: to, complete: true }
          : result;
        const seen = new Set<string>();
        const trades = tradesSchema
          .parse(batch.trades)
          .filter((trade) => {
            if (
              trade.time > to ||
              trade.time < from ||
              trade.time >= batch.cursorAt ||
              seen.has(trade.id)
            )
              return false;
            seen.add(trade.id);
            return true;
          })
          .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
        const matchingSessions = sessions.filter((session) => {
          const state = states.get(session);
          return !!state?.alerts.some(
            (alert) =>
              !alert.hit &&
              trades.some(
                (trade) =>
                  trade.time >= alert.createdAt &&
                  (alert.direction === 'above'
                    ? trade.price >= alert.target
                    : trade.price <= alert.target),
              ),
          );
        });
        const matching = new Set(matchingSessions);
        await Promise.all(
          pruneCandidates.filter((session) => !matching.has(session)).map(pruneSession),
        );
        if (trades.length) {
          for (const session of matchingSessions) {
            await store.update<WorkerState, void>(
              'alerts',
              session,
              { alerts: [], events: [] },
              (state) => {
                state.events = (state.events ?? [])
                  .filter((event) => event.time >= cutoff)
                  .slice(-500);
                const knownEvents = new Set(state.events.map((event) => event.id));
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
                  const eventId = `alert:${alert.id}`;
                  if (!knownEvents.has(eventId)) {
                    state.events.push({
                      id: eventId,
                      alertId: alert.id,
                      tradeId: trade.id,
                      time: trade.time,
                      price: trade.price,
                    });
                    knownEvents.add(eventId);
                  }
                }
                if (batch.complete) state.lastCheckedAt = startedAt;
              },
            );
          }
        }
        await store.update<AlertFeedCursor, void>(
          'alert_worker_state',
          alertFeedCursorId,
          {},
          (state) => {
            const stillCurrent =
              state.cursorAt === feed.cursorAt &&
              state.gap?.from === feed.gap?.from &&
              state.gap?.to === feed.gap?.to;
            if (!stillCurrent) return;
            state.cursorAt = batch.cursorAt;
            state.lastCheckedAt = startedAt;
            if (batch.complete) delete state.gap;
            else state.gap = batch.gap ?? { from: batch.cursorAt, to };
          },
        );
      } finally {
        running = false;
      }
    },
  };
}
