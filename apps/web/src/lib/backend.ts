import { z } from 'zod';
import { env } from '../env';
export function backendUrl(path: string): URL {
  const origin = z
    .url({ protocol: /^https?$/ })
    .parse(process.env.API_ORIGIN ?? env.NEXT_PUBLIC_API_URL);
  const url = new URL(origin);
  if (url.username || url.password) throw new Error('Invalid API origin');
  return new URL(path, url);
}
