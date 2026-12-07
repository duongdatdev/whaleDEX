import {
  outcomeMarketSchema,
  outcomesSchema,
  type OutcomeMarket,
  type OutcomeTicket,
} from '@whaledex/shared';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { parseBody } from './wallet-session.js';
import { serviceError, type SessionService } from './sessions.js';
import type { DocumentStore } from './db.js';

export const outcomeFixtures: OutcomeMarket[] = [
  {
    id: 'price',
    chances: [38, 44, 41, 50, 48, 57, 61],
    volume: 18240,
    interest: 7650,
    category: 'Crypto',
    title: 'SUI đóng cửa trên 3 DBUSDC?',
    unit: 'DBUSDC',
    initial: '2,85',
    close: '3,12',
    target: '3,00',
    yes: true,
    rule: 'Giá đóng cửa mẫu phải lớn hơn 3 DBUSDC.',
  },
  {
    id: 'volume',
    chances: [57, 60, 54, 49, 51, 46, 42],
    volume: 9600,
    interest: 8200,
    category: 'DeFi',
    title: 'Khối lượng Spot đạt 50.000 SUI?',
    unit: 'SUI',
    initial: '36.400',
    close: '48.600',
    target: '50.000',
    yes: false,
    rule: 'Tổng lượng SUI khớp mẫu phải đạt ít nhất 50.000 SUI.',
  },
  {
    id: 'validators',
    chances: [55, 56, 62, 60, 65, 69, 72],
    volume: 4320,
    interest: 2800,
    category: 'Mạng Sui',
    title: 'Có ít nhất 12 validator hoạt động?',
    unit: 'validator',
    initial: '10',
    close: '12',
    target: '12',
    yes: true,
    rule: 'Đếm validator mẫu khi kết thúc phiên.',
  },
];
export type OutcomesState = { tickets: OutcomeTicket[] };
export type OutcomesDependencies = {
  store: DocumentStore;
  sessions: SessionService;
  now: () => number;
};
export function outcomesResponse(state: OutcomesState) {
  return outcomesSchema.parse({
    mode: 'sandbox',
    markets: outcomeFixtures,
    tickets: state.tickets,
  });
}
export function registerOutcomes(app: FastifyInstance, dependencies?: OutcomesDependencies) {
  app.post('/v1/demo/outcomes/settle', async (request, reply) => {
    if (!dependencies) throw serviceError(503, 'Sandbox storage unavailable');
    const { store, sessions, now } = dependencies;
    sessions.requireSameOrigin(request);
    const { marketId } = parseBody(
      z.object({ marketId: z.string().max(32) }).strict(),
      request.body,
    );
    const market = outcomeFixtures.find((market) => market.id === marketId);
    if (!market) throw serviceError(404, 'Sandbox market unavailable');
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<OutcomesState, unknown>('demo_outcomes', id, { tickets: [] }, (state) => {
      const ticket = state.tickets.find((ticket) => ticket.marketId === marketId);
      if (!ticket) throw serviceError(409, 'Choose a sandbox prediction first');
      if (ticket.status !== 'settled') {
        ticket.status = 'settled';
        ticket.settledAt = now();
        ticket.result = market.yes;
        ticket.correct = ticket.side === market.yes;
      }
      return outcomesResponse(state);
    });
  });
  app.get('/v1/demo/outcomes', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { category } = parseBody(
      z.object({ category: z.string().max(100).optional() }),
      request.query,
    );
    const id = dependencies
      ? await dependencies.sessions.resolveDemoSession(request, reply)
      : undefined;
    const state = id ? await dependencies!.store.get<OutcomesState>('demo_outcomes', id) : null;
    return outcomesSchema.parse({
      tickets: state?.tickets ?? [],
      mode: 'sandbox',
      markets: outcomeFixtures.filter((market) => !category || market.category === category),
    });
  });
  app.get<{ Params: { id: string } }>('/v1/demo/outcomes/:id', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const market = outcomeFixtures.find((market) => market.id === request.params.id);
    if (!market) throw serviceError(404, 'Sandbox market unavailable');
    return outcomeMarketSchema.parse(market);
  });
  app.post('/v1/demo/outcomes/pick', async (request, reply) => {
    if (!dependencies) throw serviceError(503, 'Sandbox storage unavailable');
    const { store, sessions, now } = dependencies;
    sessions.requireSameOrigin(request);
    const { marketId, side } = parseBody(
      z.object({ marketId: z.string().max(32), side: z.boolean() }).strict(),
      request.body,
    );
    if (!outcomeFixtures.some((market) => market.id === marketId))
      throw serviceError(404, 'Sandbox market unavailable');
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<OutcomesState, unknown>('demo_outcomes', id, { tickets: [] }, (state) => {
      const existing = state.tickets.find((ticket) => ticket.marketId === marketId);
      if (existing?.status === 'settled') throw serviceError(409, 'Sandbox market already settled');
      if (existing) existing.side = side;
      else state.tickets.push({ marketId, side, createdAt: now(), status: 'open' });
      return outcomesResponse(state);
    });
  });
  app.post('/v1/demo/outcomes/cancel', async (request, reply) => {
    if (!dependencies) throw serviceError(503, 'Sandbox storage unavailable');
    const { store, sessions } = dependencies;
    sessions.requireSameOrigin(request);
    const { marketId } = parseBody(
      z.object({ marketId: z.string().max(32) }).strict(),
      request.body,
    );
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update<OutcomesState, unknown>('demo_outcomes', id, { tickets: [] }, (state) => {
      if (
        state.tickets.some((ticket) => ticket.marketId === marketId && ticket.status === 'settled')
      )
        throw serviceError(409, 'Sandbox market already settled');
      state.tickets = state.tickets.filter((ticket) => ticket.marketId !== marketId);
      return outcomesResponse(state);
    });
  });
}
