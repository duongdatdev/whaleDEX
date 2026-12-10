import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import { serviceError, type SessionService } from './sessions.js';
import { initialReferrals, referralAccount, referralResponse } from './referrals.js';
import { parseBody } from './wallet-session.js';

export function registerClaims(
  app: FastifyInstance,
  { store, sessions, now }: { store: DocumentStore; sessions: SessionService; now: () => number },
) {
  app.post('/v1/demo/referrals/claim', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const { idempotencyKey } = parseBody(
      z.object({ idempotencyKey: z.string().uuid() }).strict(),
      request.body,
    );
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update('demo_referrals', 'registry', initialReferrals, (state) => {
      const account = referralAccount(state, id);
      account.claims ??= [];
      if (account.claims.some((claim) => claim.id === idempotencyKey))
        return referralResponse(state, id);
      if (account.available <= 0) throw serviceError(409, 'No sandbox reward available');
      if (account.claims.length >= 1000) throw serviceError(409, 'Sandbox claim capacity reached');
      account.claims.push({ id: idempotencyKey, amount: account.available, time: now() });
      account.claimed += account.available;
      account.available = 0;
      return referralResponse(state, id);
    });
  });
}
