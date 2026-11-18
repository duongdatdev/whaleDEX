import { randomBytes } from 'node:crypto';
import { verifyPersonalMessageSignature } from '@mysten/sui/verify';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import { serviceError, type SessionService } from './sessions.js';

type Challenge = {
  nonce: string;
  address: string;
  message: string;
  expiresAt: number;
  used: boolean;
};
type WalletSession = { address: string; expiresAt: number; revoked: boolean };
const addressSchema = z.string().regex(/^0x[a-f0-9]{64}$/);
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw serviceError(400, 'Invalid request');
  return result.data;
}
export function registerWalletSession(
  app: FastifyInstance,
  {
    store,
    sessions,
    origin,
    now,
  }: { store: DocumentStore; sessions: SessionService; origin: string; now: () => number },
) {
  app.post('/v1/auth/challenge', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const { address } = parseBody(z.object({ address: addressSchema }).strict(), request.body);
    const demo = await sessions.resolveDemoSession(request, reply);
    const nonce = randomBytes(32).toString('hex');
    const expiresAt = now() + 5 * 60 * 1000;
    const message = `WhaleDEX wallet session\nOrigin: ${origin}\nAddress: ${address}\nNonce: ${nonce}\nIssued: ${new Date(now()).toISOString()}\nExpires: ${new Date(expiresAt).toISOString()}\nPurpose: authenticate read-only app services; no transaction authorization`;
    await store.update<Challenge, void>(
      'wallet_challenges',
      demo,
      { nonce, address, message, expiresAt, used: false },
      (state) =>
        Object.assign(state, { nonce, address, message, expiresAt, used: false }) && undefined,
    );
    return { nonce, message, expiresAt };
  });
  app.post('/v1/auth/verify', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const { nonce, signature } = parseBody(
      z
        .object({
          nonce: z.string().regex(/^[a-f0-9]{64}$/),
          signature: z.string().min(1).max(10000),
        })
        .strict(),
      request.body,
    );
    const demo = await sessions.resolveDemoSession(request, reply);
    const challenge = await store.update<Challenge | Record<string, never>, Challenge>(
      'wallet_challenges',
      demo,
      {},
      (state) => {
        if (
          !('nonce' in state) ||
          state.nonce !== nonce ||
          state.used ||
          Number(state.expiresAt) <= now()
        )
          throw serviceError(401, 'Challenge unavailable');
        state.used = true;
        return { ...state } as Challenge;
      },
    );
    try {
      await verifyPersonalMessageSignature(new TextEncoder().encode(challenge.message), signature, {
        address: challenge.address,
      });
    } catch {
      throw serviceError(401, 'Signature rejected');
    }
    const token = randomBytes(32).toString('hex');
    await store.update<WalletSession, void>(
      'wallet_sessions',
      token,
      { address: challenge.address, expiresAt: now() + 60 * 60 * 1000, revoked: false },
      () => undefined,
    );
    reply.header(
      'Set-Cookie',
      `whaledex_wallet=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600${origin.startsWith('https:') ? '; Secure' : ''}`,
    );
    return { address: challenge.address, expiresAt: now() + 60 * 60 * 1000 };
  });
  app.get('/v1/auth/session', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const token = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('whaledex_wallet='))
      ?.slice('whaledex_wallet='.length);
    const session =
      token && /^[a-f0-9]{64}$/.test(token)
        ? await store.get<WalletSession>('wallet_sessions', token)
        : null;
    if (!session || session.revoked || session.expiresAt <= now())
      throw serviceError(401, 'Wallet session required');
    return { address: session.address, expiresAt: session.expiresAt };
  });
  app.post('/v1/auth/logout', async (request, reply) => {
    sessions.requireSameOrigin(request);
    const token = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('whaledex_wallet='))
      ?.slice('whaledex_wallet='.length);
    if (token && /^[a-f0-9]{64}$/.test(token))
      await store.update('wallet_sessions', token, { revoked: true }, (state) => {
        state.revoked = true;
      });
    reply.header('Set-Cookie', 'whaledex_wallet=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
    return { loggedOut: true };
  });
}
