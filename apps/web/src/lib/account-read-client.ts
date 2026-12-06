import { z } from 'zod';
export async function readAccountApi<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch('/api/account-data/' + path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Account source unavailable');
  return schema.parse(await response.json());
}
