import type { FastifyInstance } from 'fastify';

type CachedResponse = { expiresAt: number; response: Response };
type FetchInput = Parameters<typeof fetch>[0];
const indexerCache = new Map<string, CachedResponse>();
const indexerReads = new Map<string, Promise<Response>>();
let globalActive = 0;
let sourceWindowStart = Date.now();
let sourceWindowCount = 0;

function publicIndexerKey(input: FetchInput, init?: RequestInit): string | null {
  if ((init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase() !== 'GET')
    return null;
  try {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (
      url.origin !== 'https://deepbook-indexer.testnet.mystenlabs.com' ||
      !/^\/(?:trades|ohclv)\/[A-Z_]+$/.test(url.pathname)
    )
      return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function cachedIndexerRead(key: string, load: () => Promise<Response>, now: () => number) {
  const time = now();
  for (const [entryKey, entry] of indexerCache)
    if (entry.expiresAt <= time) indexerCache.delete(entryKey);
  const cached = indexerCache.get(key);
  if (cached) return cached.response.clone();
  const pending = indexerReads.get(key);
  if (pending) return (await pending).clone();
  const current = load()
    .then((response) => {
      if (response.ok) {
        if (indexerCache.size >= 500) indexerCache.delete(indexerCache.keys().next().value!);
        indexerCache.set(key, { response: response.clone(), expiresAt: now() + 2000 });
      }
      return response;
    })
    .finally(() => indexerReads.delete(key));
  indexerReads.set(key, current);
  return (await current).clone();
}
export function createBoundedFetch(
  read: typeof fetch = fetch,
  timeoutMs = 4000,
  maxConcurrent = 12,
  requestsPerMinute = 120,
  now: () => number = Date.now,
): typeof fetch {
  let active = 0;
  const cacheableRead = read === fetch;
  return async (input, init) => {
    const request = async () => {
      const time = now();
      if (time < sourceWindowStart || time - sourceWindowStart >= 60_000) {
        sourceWindowStart = time;
        sourceWindowCount = 0;
      }
      if (sourceWindowCount >= requestsPerMinute) throw new Error('UPSTREAM_RATE_LIMIT');
      if (globalActive >= maxConcurrent || active >= maxConcurrent)
        throw new Error('UPSTREAM_BUSY');
      sourceWindowCount++;
      globalActive++;
      active++;
      const signal = init?.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      try {
        return await read(input, { ...init, signal });
      } finally {
        globalActive--;
        active--;
      }
    };
    const key = cacheableRead ? publicIndexerKey(input, init) : null;
    return key ? cachedIndexerRead(key, request, now) : request();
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
