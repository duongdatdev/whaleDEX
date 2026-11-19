import { afterEach, expect, it, vi } from 'vitest';
import { GET, POST } from './route';
afterEach(() => vi.unstubAllGlobals());
it('restricts proxy targets and rejects cross-origin writes before fetching', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  expect(
    (
      await GET(new Request('http://localhost/api/application/x'), {
        params: Promise.resolve({ path: ['http:', 'evil.test'] }),
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await POST(
        new Request('http://localhost/api/application/alerts', {
          method: 'POST',
          headers: { origin: 'https://evil.test' },
        }),
        { params: Promise.resolve({ path: ['alerts'] }) },
      )
    ).status,
  ).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});
it('propagates cookies and every Set-Cookie while stripping unknown query keys', async () => {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  headers.append('Set-Cookie', 'one=1; HttpOnly');
  headers.append('Set-Cookie', 'two=2; HttpOnly');
  const fetcher = vi.fn(async (_input: URL, _init: RequestInit) => new Response('{}', { headers }));
  vi.stubGlobal('fetch', fetcher);
  const response = await GET(
    new Request('http://localhost/api/application/alerts?destination=https://evil.test', {
      headers: { cookie: 'whaledex_demo=abc' },
    }),
    { params: Promise.resolve({ path: ['alerts'] }) },
  );
  expect(String(fetcher.mock.calls[0]?.[0])).toBe('http://127.0.0.1:3001/v1/alerts');
  expect(response.headers.getSetCookie()).toHaveLength(2);
  expect(response.headers.get('cache-control')).toBe('no-store');
});
