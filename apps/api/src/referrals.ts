import { referralCodeSchema, referralsSchema } from '@whaledex/shared';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import { serviceError, type SessionService } from './sessions.js';
import { parseBody } from './wallet-session.js';

export type ReferralAccount = {
  appliedCode: string | null;
  available: number;
  claimed: number;
  claims?: { id: string; amount: number; time: number }[];
};
export type ReferralState = {
  codes: Record<string, { owner: string; referrals: number; rewards: number }>;
  accounts: Record<string, ReferralAccount>;
};
export const initialReferrals: ReferralState = {
  codes: { 'SUI-DEMO': { owner: 'fixture', referrals: 0, rewards: 0 } },
  accounts: {},
};
export function referralAccount(state: ReferralState, id: string) {
  if (!Object.hasOwn(state.accounts, id)) {
    if (Object.keys(state.accounts).length >= 10000)
      throw serviceError(409, 'Sandbox session capacity reached');
    state.accounts[id] = { appliedCode: null, available: 0, claimed: 0 };
  }
  return state.accounts[id]!;
}
export function referralResponse(state: ReferralState, id: string) {
  const account = referralAccount(state, id);
  return referralsSchema.parse({
    mode: 'sandbox',
    ...account,
    codes: Object.entries(state.codes)
      .filter(([, code]) => code.owner === id)
      .map(([code, data]) => ({ code, referrals: data.referrals, rewards: data.rewards })),
  });
}
export function registerReferrals(
  app: FastifyInstance,
  { store, sessions }: { store: DocumentStore; sessions: SessionService },
) {
  app.get('/v1/demo/referrals', async (request, reply) => {
    const id = await sessions.resolveDemoSession(request, reply);
    const state = await store.get<ReferralState>('demo_referrals', 'registry');
    return referralResponse(state ?? structuredClone(initialReferrals), id);
  });
  app.post('/v1/demo/referrals/create', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const { code } = parseBody(z.object({ code: referralCodeSchema }).strict(), request.body);
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update('demo_referrals', 'registry', initialReferrals, (state) => {
      if (Object.hasOwn(state.codes, code)) {
        if (state.codes[code]!.owner !== id) throw serviceError(409, 'Code unavailable');
        return referralResponse(state, id);
      }
      if (Object.values(state.codes).filter((code) => code.owner === id).length >= 10)
        throw serviceError(409, 'Code limit reached');
      state.codes[code] = { owner: id, referrals: 0, rewards: 0 };
      return referralResponse(state, id);
    });
  });
  app.post('/v1/demo/referrals/apply', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const { code } = parseBody(z.object({ code: referralCodeSchema }).strict(), request.body);
    const id = await sessions.resolveDemoSession(request, reply);
    return store.update('demo_referrals', 'registry', initialReferrals, (state) => {
      const account = referralAccount(state, id);
      if (account.appliedCode === code) return referralResponse(state, id);
      if (account.appliedCode) throw serviceError(409, 'Referral already applied');
      const referral = Object.hasOwn(state.codes, code) ? state.codes[code] : undefined;
      if (!referral || referral.owner === id) throw serviceError(409, 'Referral code unavailable');
      account.appliedCode = code;
      referral.referrals += 1;
      referral.rewards += 4;
      referralAccount(state, referral.owner).available += 4;
      return referralResponse(state, id);
    });
  });
}
