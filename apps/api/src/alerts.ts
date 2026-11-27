import { randomUUID } from 'node:crypto';
import { alertResponseSchema, createAlertSchema, type ApplicationAlert } from '@whaledex/shared';
import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import { serviceError, type SessionService } from './sessions.js';
import { parseBody } from './wallet-session.js';

export type AlertsState = { alerts: ApplicationAlert[] };
export function registerAlerts(
  app: FastifyInstance,
  { store, sessions, now }: { store: DocumentStore; sessions: SessionService; now: () => number },
) {
  app.get('/v1/alerts', async (request, reply) => {
    const id = await sessions.resolveDemoSession(request, reply);
    const state = await store.get<AlertsState>('alerts', id);
    return alertResponseSchema.parse({ alerts: state?.alerts ?? [], persistent: true });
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
  app.delete<{ Params: { id: string } }>('/v1/alerts/:id', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<AlertsState, unknown>('alerts', id, { alerts: [] }, (state) => {
      state.alerts = state.alerts.filter((alert) => alert.id !== request.params.id);
      return alertResponseSchema.parse({ alerts: state.alerts, persistent: true });
    });
  });
}
