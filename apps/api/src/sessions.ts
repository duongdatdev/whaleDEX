import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { DocumentStore } from './db.js';

export function serviceError(statusCode: number, message: string): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode });
}

export type SessionDependencies = {
  store: DocumentStore;
  origin: string;
  now?: () => number;
  secureCookies?: boolean;
};
export function createSessionService({
  store,
  origin,
  now = Date.now,
  secureCookies = origin.startsWith('https:'),
}: SessionDependencies) {
  const lifetime = 30 * 24 * 60 * 60 * 1000;
  function requireSameOrigin(request: FastifyRequest) {
    if (request.headers.origin !== origin) throw serviceError(403, 'Origin rejected');
  }
  async function resolveDemoSession(request: FastifyRequest, reply: FastifyReply) {
    reply.header('Cache-Control', 'no-store');
    const token = request.headers.cookie
      ?.split(';')
      .map((value) => value.trim())
      .find((value) => value.startsWith('whaledex_demo='))
      ?.slice('whaledex_demo='.length);
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const session = await store.get<{ expiresAt: number }>('demo_sessions', token);
      if (session && session.expiresAt > now()) return token;
    }
    const id = randomBytes(32).toString('hex');
    await store.update('demo_sessions', id, { expiresAt: now() + lifetime }, () => undefined);
    reply.header(
      'Set-Cookie',
      `whaledex_demo=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${lifetime / 1000}${secureCookies ? '; Secure' : ''}`,
    );
    return id;
  }
  return { resolveDemoSession, requireSameOrigin };
}

export type SessionService = ReturnType<typeof createSessionService>;
