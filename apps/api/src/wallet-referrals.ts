import { randomBytes } from 'node:crypto';
import { walletReferralsSchema } from '@whaledex/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DocumentStore } from './db.js';
import { serviceError, type SessionService } from './sessions.js';
import { parseBody, requireMatchingWallet } from './wallet-session.js';

const codeSchema = z.string().regex(/^[A-Z0-9]{10}$/);
type ReferralState = {
  codes: Record<string, { owner: string; createdAt: number }>;
  invitees: Record<string, { code: string; createdAt: number }>;
};
const emptyState: ReferralState = { codes: {}, invitees: {} };
const registry = 'wallet_referrals';
const registryId = 'registry';

function response(state: ReferralState, address: string) {
  const inviteCode =
    Object.entries(state.codes).find(([, item]) => item.owner === address)?.[0] ?? null;
  const referredBy = state.invitees[address]?.code ?? null;
  return walletReferralsSchema.parse({
    mode: 'wallet',
    inviteCode,
    referredBy,
    referralCount: inviteCode
      ? Object.values(state.invitees).filter((item) => item.code === inviteCode).length
      : 0,
    canRedeem: referredBy === null,
  });
}

export function registerWalletReferrals(
  app: FastifyInstance,
  {
    store,
    sessions,
    readWallet,
    now = Date.now,
  }: {
    store: DocumentStore;
    sessions: SessionService;
    readWallet: (request: FastifyRequest) => Promise<{ address: string } | null>;
    now?: () => number;
  },
) {
  function wallet(request: FastifyRequest) {
    return readWallet(request).then((session) => requireMatchingWallet(request, session));
  }

  app.get('/v1/wallet/referrals', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const address = await wallet(request);
    return response((await store.get<ReferralState>(registry, registryId)) ?? emptyState, address);
  });

  app.post('/v1/wallet/referrals/create', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    sessions.requireSameOrigin(request);
    parseBody(z.object({}).strict(), request.body);
    const address = await wallet(request);
    return store.update<ReferralState, ReturnType<typeof response>>(
      registry,
      registryId,
      emptyState,
      (state) => {
        const existing = Object.entries(state.codes).find(([, item]) => item.owner === address);
        if (existing) return response(state, address);
        if (Object.keys(state.codes).length >= 10_000)
          throw serviceError(409, 'Referral capacity reached');
        let code = '';
        for (let attempt = 0; attempt < 8; attempt++) {
          code = randomBytes(8).toString('hex').slice(0, 10).toUpperCase();
          if (!Object.hasOwn(state.codes, code)) break;
          code = '';
        }
        if (!code) throw serviceError(503, 'Could not create referral code');
        state.codes[code] = { owner: address, createdAt: now() };
        return response(state, address);
      },
    );
  });

  app.post('/v1/wallet/referrals/redeem', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    sessions.requireSameOrigin(request);
    const { code } = parseBody(z.object({ code: codeSchema }).strict(), request.body);
    const address = await wallet(request);
    return store.update<ReferralState, ReturnType<typeof response>>(
      registry,
      registryId,
      emptyState,
      (state) => {
        const existing = state.invitees[address];
        if (existing?.code === code) return response(state, address);
        if (existing) throw serviceError(409, 'Referral already redeemed');
        if (Object.keys(state.invitees).length >= 20_000)
          throw serviceError(409, 'Referral capacity reached');
        const referral = state.codes[code];
        if (!referral || referral.owner === address)
          throw serviceError(409, 'Referral code unavailable');
        state.invitees[address] = { code, createdAt: now() };
        return response(state, address);
      },
    );
  });
}
