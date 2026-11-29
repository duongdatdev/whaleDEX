import { createHash, randomBytes } from 'node:crypto';
import { verifyPersonalMessageSignature } from '@mysten/sui/verify';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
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
export function requireMatchingWallet(request: FastifyRequest, wallet: { address: string } | null) {
  if (!wallet) throw serviceError(401, 'Wallet session required');
  const { address } = parseBody(z.object({ address: addressSchema }).strict(), request.query);
  if (address !== wallet.address) throw serviceError(403, 'Wallet session does not match');
  return wallet.address;
}
export function registerWalletSession(
  app: FastifyInstance,
  {
    store,
    sessions,
    origin,
    now,
    administrator,
  }: {
    store: DocumentStore;
    sessions: SessionService;
    origin: string;
    now: () => number;
    administrator?: ReadonlySet<string>;
  },
) {
  const prefix = administrator ? '/v1/admin/auth' : '/v1/auth';
  const challengeStore = administrator ? 'admin_wallet_challenges' : 'wallet_challenges';
  const sessionStore = administrator ? 'admin_wallet_sessions' : 'wallet_sessions';
  const cookieName = administrator ? 'whaledex_admin' : 'whaledex_wallet';
  const cookiePath = administrator ? '/api/application/admin' : '/';
  const cookieFlags = `Path=${cookiePath}; HttpOnly; SameSite=Strict${origin.startsWith('https:') ? '; Secure' : ''}`;
  const lifetime = administrator ? 900 : 3600;
  const authLimits = administrator ? { bodyLimit: 32768 } : {};
  let adminWindow: { start: number; requests: number } | undefined;

  function requireOrigin(request: FastifyRequest) {
    sessions.requireSameOrigin(request);
    if (!administrator) return;
    const time = now();
    if (!adminWindow || time - adminWindow.start >= 60_000)
      adminWindow = { start: time, requests: 0 };
    if (++adminWindow.requests > 30) throw serviceError(429, 'Try again in one minute');
  }
  function readToken(request: FastifyRequest) {
    const prefix = `${cookieName}=`;
    const token = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix))
      ?.slice(prefix.length);
    return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
  }
  function sessionKey(token: string) {
    return administrator ? createHash('sha256').update(token).digest('hex') : token;
  }
  async function readSession(request: FastifyRequest) {
    const token = readToken(request);
    const session = token ? await store.get<WalletSession>(sessionStore, sessionKey(token)) : null;
    if (!session || session.revoked || session.expiresAt <= now()) return null;
    return !administrator || administrator.has(session.address) ? session : null;
  }

  app.post(prefix + '/challenge', authLimits, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    requireOrigin(request);
    const { address } = parseBody(z.object({ address: addressSchema }).strict(), request.body);
    if (administrator && !administrator.has(address))
      throw serviceError(403, 'Admin access denied');
    const demo = await sessions.resolveDemoSession(request, reply);
    const nonce = randomBytes(32).toString('hex');
    const expiresAt = now() + 5 * 60 * 1000;
    const purpose = administrator
      ? 'Authorize a WhaleDEX administration session for publishing announcements; no blockchain transaction'
      : 'Authenticate WhaleDEX account services; no blockchain transaction authorization';
    const message = `WhaleDEX wallet session\nOrigin: ${origin}\nAddress: ${address}\nNonce: ${nonce}\nIssued: ${new Date(now()).toISOString()}\nExpires: ${new Date(expiresAt).toISOString()}\nPurpose: ${purpose}`;
    await store.update<Challenge, void>(
      challengeStore,
      demo,
      { nonce, address, message, expiresAt, used: false },
      (state) =>
        Object.assign(state, { nonce, address, message, expiresAt, used: false }) && undefined,
    );
    return { nonce, message, expiresAt };
  });
  app.post(prefix + '/verify', authLimits, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    requireOrigin(request);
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
      challengeStore,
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
    if (administrator && !administrator.has(challenge.address))
      throw serviceError(403, 'Admin access denied');
    try {
      await verifyPersonalMessageSignature(new TextEncoder().encode(challenge.message), signature, {
        address: challenge.address,
      });
    } catch {
      throw serviceError(401, 'Signature rejected');
    }
    const token = randomBytes(32).toString('hex');
    const expiresAt = now() + lifetime * 1000;
    await store.update<WalletSession, void>(
      sessionStore,
      sessionKey(token),
      { address: challenge.address, expiresAt, revoked: false },
      () => undefined,
    );
    reply.header('Set-Cookie', `${cookieName}=${token}; ${cookieFlags}; Max-Age=${lifetime}`);
    return { address: challenge.address, expiresAt };
  });
  app.get(prefix + '/session', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const session = await readSession(request);
    if (!session) throw serviceError(401, 'Wallet session required');
    return { address: session.address, expiresAt: session.expiresAt };
  });
  app.post(prefix + '/logout', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    sessions.requireSameOrigin(request);
    const token = readToken(request);
    if (token && (!administrator || (await readSession(request))))
      await store.update(sessionStore, sessionKey(token), { revoked: true }, (state) => {
        state.revoked = true;
      });
    reply.header('Set-Cookie', `${cookieName}=; ${cookieFlags}; Max-Age=0`);
    return { loggedOut: true };
  });
  return readSession;
}
