import { z } from 'zod';
import { isIP } from 'node:net';
import { env } from '../env';
export function backendUrl(path: string): URL {
  const origin = z
    .url({ protocol: /^https?$/ })
    .parse(process.env.API_ORIGIN ?? env.NEXT_PUBLIC_API_URL);
  const url = new URL(origin);
  if (url.username || url.password) throw new Error('Invalid API origin');
  return new URL(path, url);
}

export function marketClientKey(request: Request): string | null {
  const trustForwardedIp = z
    .enum(['true', 'false'])
    .default('false')
    .parse(process.env.MARKET_READ_TRUST_FORWARDED_IP);
  if (trustForwardedIp !== 'true') return null;
  // Enable this only when the ingress proxy overwrites these headers.
  const realIp = request.headers.get('x-real-ip')?.trim();
  const forwardedIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const candidate = realIp || forwardedIp;
  return candidate && isIP(candidate) ? candidate.toLowerCase() : null;
}

export function createFixedWindowLimiter({
  now = Date.now,
  limit = 120,
  windowMs = 60_000,
  maxClients = 10_000,
}: {
  now?: () => number;
  limit?: number;
  windowMs?: number;
  maxClients?: number;
} = {}) {
  const clients = new Map<string, { start: number; count: number }>();
  return (client: string) => {
    const time = now();
    for (const [key, entry] of clients) if (time - entry.start >= windowMs) clients.delete(key);
    let entry = clients.get(client);
    if (!entry) {
      if (clients.size >= maxClients)
        return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) };
      entry = { start: time, count: 0 };
      clients.set(client, entry);
    }
    if (++entry.count <= limit) return { allowed: true, retryAfter: 0 };
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((entry.start + windowMs - time) / 1000)),
    };
  };
}

export function createMarketReadCache(
  now: () => number = Date.now,
  ttlMs = 3000,
  maxEntries = 500,
) {
  const values = new Map<string, { expiresAt: number; value: unknown }>();
  const pending = new Map<string, Promise<unknown>>();
  return async <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const time = now();
    for (const [entryKey, entry] of values) if (entry.expiresAt <= time) values.delete(entryKey);
    const cached = values.get(key);
    if (cached) return structuredClone(cached.value as T);
    const existing = pending.get(key);
    if (existing) return structuredClone((await existing) as T);
    const request = load()
      .then((value) => {
        if (ttlMs > 0) {
          if (values.size >= maxEntries) values.delete(values.keys().next().value!);
          values.set(key, { expiresAt: now() + ttlMs, value: structuredClone(value) });
        }
        return value;
      })
      .finally(() => pending.delete(key));
    pending.set(key, request);
    return structuredClone((await request) as T);
  };
}
