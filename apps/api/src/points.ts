import { pointsLedgerSchema, type PointsLedger } from '@whaledex/shared';
import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import type { SessionService } from './sessions.js';

type PointsState = { entries: PointsLedger['entries'] };
export function registerPoints(
  app: FastifyInstance,
  { store, sessions, now }: { store: DocumentStore; sessions: SessionService; now: () => number },
) {
  const initial: PointsState = {
    entries: [
      { id: 'fixture-week-one', period: 'Tuần 1 mẫu', points: 95, finalized: true, createdAt: 0 },
      { id: 'fixture-week-two', period: 'Tuần 2 mẫu', points: 120, finalized: false, createdAt: 0 },
    ],
  };
  function response(state: PointsState) {
    return pointsLedgerSchema.parse({
      mode: 'sandbox',
      total: state.entries.reduce((sum, entry) => sum + entry.points, 0),
      entries: state.entries,
    });
  }
  app.get('/v1/demo/points', async (request, reply) => {
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<PointsState, PointsLedger>('demo_points', id, initial, response);
  });
  app.post('/v1/demo/points/checkin', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<PointsState, PointsLedger>('demo_points', id, initial, (state) => {
      const date = new Date(now()).toISOString().slice(0, 10);
      const key = `checkin:${date}`;
      if (!state.entries.some((entry) => entry.id === key))
        state.entries.push({
          id: key,
          period: date + ' UTC',
          points: 10,
          finalized: true,
          createdAt: now(),
        });
      return response(state);
    });
  });
}
