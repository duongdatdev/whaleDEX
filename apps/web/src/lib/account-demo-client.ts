import { accountDemoResponseSchema } from '@whaledex/shared';
const bootstrapKey = Symbol.for('whaledex.demo.session.bootstrap');
const shared = globalThis as typeof globalThis & { [bootstrapKey]?: Promise<void> };
export async function accountDemoRequest(path: string, init: RequestInit = {}) {
  shared[bootstrapKey] ??= fetch('/api/application/demo/session', { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error('Demo session unavailable');
    })
    .catch((error) => {
      delete shared[bootstrapKey];
      throw error;
    });
  await shared[bootstrapKey];
  const response = await fetch('/api/account-demo/' + path, { ...init, cache: 'no-store' });
  if (!response.ok) throw new Error('Demo operation unavailable');
  const schema = accountDemoResponseSchema(path, init.method ?? 'GET');
  if (schema) {
    const data = schema.parse(await response.json());
    return new Response(JSON.stringify(data), {
      status: response.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return response;
}
