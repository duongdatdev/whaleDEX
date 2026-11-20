import type { FastifyInstance } from 'fastify';
export function createBoundedFetch(
  read: typeof fetch = fetch,
  timeoutMs = 4000,
  maxConcurrent = 12,
): typeof fetch {
  let active = 0;
  return async (input, init) => {
    if (active >= maxConcurrent) throw new Error('UPSTREAM_BUSY');
    active++;
    const signal = init?.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs);
    try {
      return await read(input, { ...init, signal });
    } finally {
      active--;
    }
  };
}
export function registerReadControls(
  app: FastifyInstance,
  now: () => number = Date.now,
  limit = 120,
) {
  const clients = new Map<string, { start: number; count: number }>();
  app.addHook('onRequest', async (request, reply) => {
    if (!/^\/v1\/(markets|explorer)(\/|\?|$)/.test(request.url)) return;
    const time = now();
    for (const [ip, entry] of clients) if (time - entry.start >= 60_000) clients.delete(ip);
    let entry = clients.get(request.ip);
    if (!entry) {
      if (clients.size >= 1000)
        return reply.code(429).header('Retry-After', '60').send({ error: 'READ_RATE_LIMIT' });
      entry = { start: time, count: 0 };
      clients.set(request.ip, entry);
    }
    if (++entry.count > limit)
      return reply
        .code(429)
        .header('Retry-After', String(Math.max(1, Math.ceil((entry.start + 60_000 - time) / 1000))))
        .send({ error: 'READ_RATE_LIMIT' });
  });
  app.addHook('onClose', async () => {
    clients.clear();
  });
}
