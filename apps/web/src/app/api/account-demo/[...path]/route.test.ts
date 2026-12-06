import { afterEach, it, expect, vi } from 'vitest';
import { POST } from './route';
afterEach(() => vi.unstubAllGlobals());
it('passes the actual browser origin and opaque session through the server-only backend', async () => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response('{"mode":"demo"}', {
      status: 200,
      headers: { 'Set-Cookie': 'whaledex_demo=opaque; HttpOnly' },
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const response = await POST(
    new Request('http://127.0.0.1:43100/api/account-demo/subaccounts', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', cookie: 'whaledex_demo=opaque' },
      body: '{"name":"Sample"}',
    }),
    { params: Promise.resolve({ path: ['subaccounts'] }) },
  );
  expect(response.status).toBe(200);
  const init = fetcher.mock.calls[0]?.[1];
  expect(init.headers.get('origin')).toBe('http://localhost:3000');
  expect(init.headers.get('cookie')).toBe('whaledex_demo=opaque');
  expect(response.headers.get('Set-Cookie')).toContain('HttpOnly');
});
it('rejects missing mutation origins and unsafe paths before contacting the API', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  expect(
    (
      await POST(new Request('http://localhost/api/account-demo/subaccounts', { method: 'POST' }), {
        params: Promise.resolve({ path: ['subaccounts'] }),
      })
    ).status,
  ).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});
