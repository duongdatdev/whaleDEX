import { pointsLedgerSchema, walletPointsSchema, type PointsLedger } from '@whaledex/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DocumentStore } from './db.js';
import type { SessionService } from './sessions.js';
import { requireMatchingWallet } from './wallet-session.js';

type PointsState = { entries: PointsLedger['entries'] };
export function registerPoints(
  app: FastifyInstance,
  {
    store,
    sessions,
    now,
    readWallet,
  }: {
    store: DocumentStore;
    sessions: SessionService;
    now: () => number;
    readWallet: (request: FastifyRequest) => Promise<{ address: string } | null>;
  },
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
  function checkIn(state: PointsState, time: number) {
    const date = new Date(time).toISOString().slice(0, 10);
    const key = `checkin:${date}`;
    if (!state.entries.some((entry) => entry.id === key))
      state.entries.push({
        id: key,
        period: date + ' UTC',
        points: 10,
        finalized: true,
        createdAt: time,
      });
  }
  function walletResponse(state: PointsState) {
    const day = new Date(now()).toISOString().slice(0, 10);
    return walletPointsSchema.parse({
      ...response(state),
      mode: 'wallet',
      canCheckIn: !state.entries.some(({ id }) => id === `checkin:${day}`),
    });
  }
  app.get('/v1/points', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const address = requireMatchingWallet(request, await readWallet(request));
    return walletResponse(
      (await store.get<PointsState>('wallet_points', address)) ?? { entries: [] },
    );
  });
  app.post('/v1/points/checkin', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    sessions.requireSameOrigin(request);
    const address = requireMatchingWallet(request, await readWallet(request));
    const time = now();
    return store.update<PointsState, ReturnType<typeof walletResponse>>(
      'wallet_points',
      address,
      { entries: [] },
      (state) => {
        checkIn(state, time);
        return walletResponse(state);
      },
    );
  });
  app.get('/v1/demo/points', async (request, reply) => {
    const id = await sessions.resolveDemoSession(request, reply);
    return response((await store.get<PointsState>('demo_points', id)) ?? initial);
  });
  app.post('/v1/demo/points/checkin', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<PointsState, PointsLedger>('demo_points', id, initial, (state) => {
      checkIn(state, now());
      return response(state);
    });
  });
}
