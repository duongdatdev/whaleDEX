import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import { createSessionService, serviceError } from './sessions.js';
import { registerWalletSession } from './wallet-session.js';
import { registerPortfolio, type PortfolioDependencies } from './portfolio.js';

export type ApplicationDependencies = PortfolioDependencies & {
  store?: DocumentStore;
  origin?: string;
  now?: () => number;
};

export function registerApplicationServices(
  app: FastifyInstance,
  dependencies: ApplicationDependencies = {},
) {
  const { store, origin = 'http://localhost:3000', now = Date.now } = dependencies;
  const sessions = store ? createSessionService({ store, origin, now }) : null;
  if (store && sessions) registerWalletSession(app, { store, sessions, origin, now });
  registerPortfolio(app, dependencies);
  app.get('/v1/demo/session', async (request, reply) => {
    if (!sessions) throw serviceError(503, 'Application storage unavailable');
    await sessions.resolveDemoSession(request, reply);
    return { mode: 'sandbox', persistent: true };
  });
  return sessions;
}
