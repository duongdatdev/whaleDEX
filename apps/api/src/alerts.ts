import { randomUUID } from 'node:crypto';
import {
  alertResponseSchema,
  alertSchema,
  createAlertSchema,
  type ApplicationAlert,
} from '@whaledex/shared';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import { serviceError, type SessionService } from './sessions.js';
import { parseBody } from './wallet-session.js';
import { alertFeedCursorId, type AlertFeedCursor } from './alert-worker.js';

export type AlertsState = { alerts: ApplicationAlert[]; legacyImportIds?: string[] };
const legacyAlertImportSchema = z.array(alertSchema).max(100);
export function registerAlerts(
  app: FastifyInstance,
  { store, sessions, now }: { store: DocumentStore; sessions: SessionService; now: () => number },
) {
  app.get('/v1/alerts', async (request, reply) => {
    const id = await sessions.resolveDemoSession(request, reply);
    const state = await store.get<AlertsState>('alerts', id);
    return alertResponseSchema.parse({ alerts: state?.alerts ?? [], persistent: true });
  });
  app.get('/v1/alerts/status', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    await sessions.resolveDemoSession(request, reply);
    const feed = await store.get<AlertFeedCursor>('alert_worker_state', alertFeedCursorId);
    const status = feed?.gap
      ? 'gap'
      : feed?.lastCheckedAt == null
        ? 'unknown'
        : now() - feed.lastCheckedAt > 45_000
          ? 'delayed'
          : 'current';
    return {
      status,
      lastCheckedAt: feed?.lastCheckedAt ?? null,
      cursorAt: feed?.cursorAt ?? null,
      gap: feed?.gap ?? null,
    };
  });
  app.post('/v1/alerts', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const input = parseBody(createAlertSchema, request.body);
    const id = await sessions.resolveDemoSession(request, reply);
    await store.update('alert_registry', 'sessions', { ids: [] as string[] }, (state) => {
      if (!state.ids.includes(id)) state.ids.push(id);
    });
    return store.update<AlertsState, unknown>('alerts', id, { alerts: [] }, (state) => {
      if (state.alerts.length >= 100) throw serviceError(409, 'Alert limit reached');
      state.alerts.unshift({ ...input, id: randomUUID(), createdAt: now() });
      return alertResponseSchema.parse({ alerts: state.alerts, persistent: true });
    });
  });
  app.post('/v1/alerts/import', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const imported = parseBody(legacyAlertImportSchema, request.body);
    const id = await sessions.resolveDemoSession(request, reply);
    await store.update('alert_registry', 'sessions', { ids: [] as string[] }, (state) => {
      if (!state.ids.includes(id)) state.ids.push(id);
    });
    return store.update<AlertsState, unknown>('alerts', id, { alerts: [] }, (state) => {
      const activeIds = new Set(state.alerts.map((alert) => alert.id));
      const importedIds = new Set(state.legacyImportIds);
      const newAlerts: ApplicationAlert[] = [];
      for (const alert of imported) {
        if (importedIds.has(alert.id)) continue;
        importedIds.add(alert.id);
        if (!activeIds.has(alert.id)) newAlerts.push(alert);
      }
      if (state.alerts.length + newAlerts.length > 100 || importedIds.size > 1000)
        throw serviceError(409, 'Alert limit reached');
      state.alerts.push(...newAlerts);
      state.legacyImportIds = [...importedIds];
      return alertResponseSchema.parse({ alerts: state.alerts, persistent: true });
    });
  });
  app.delete<{ Params: { id: string } }>('/v1/alerts/:id', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<AlertsState, unknown>('alerts', id, { alerts: [] }, (state) => {
      state.alerts = state.alerts.filter((alert) => alert.id !== request.params.id);
      return alertResponseSchema.parse({ alerts: state.alerts, persistent: true });
    });
  });
}
