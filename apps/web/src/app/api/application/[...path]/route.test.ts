import { afterEach, expect, it, vi } from 'vitest';
import { GET, POST, DELETE } from './route';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('validates the configured public origin when Next reconstructs an internal URL', async () => {
  vi.stubEnv('APP_ORIGIN', 'http://127.0.0.1:43100');
  const fetcher = vi.fn(async (input: URL, init: RequestInit) => {
    expect(input.pathname).toBe('/v1/auth/logout');
    expect(new Headers(init.headers).get('origin')).toBe('http://127.0.0.1:43100');
    return Response.json({ loggedOut: true });
  });
  vi.stubGlobal('fetch', fetcher);
  const result = await POST(
    new Request('http://localhost:3000/api/application/auth/logout', {
      method: 'POST',
      headers: { origin: 'http://127.0.0.1:43100' },
    }),
    { params: Promise.resolve({ path: ['auth', 'logout'] }) },
  );
  expect(result.status).toBe(200);
});
it('proxies the public database status without creating a session', async () => {
  const fetcher = vi.fn(async (input: URL, init: RequestInit) => {
    expect(input.pathname).toBe('/v1/status');
    expect(new Headers(init.headers).has('cookie')).toBe(false);
    return Response.json({ storage: { status: 'unavailable' } });
  });
  vi.stubGlobal('fetch', fetcher);
  const response = await GET(new Request('http://localhost/api/application/status'), {
    params: Promise.resolve({ path: ['status'] }),
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ storage: { status: 'unavailable' } });
});
it('proxies the alert backfill status through the same-origin application route', async () => {
  const fetcher = vi.fn(async (input: URL) => {
    expect(input.pathname).toBe('/v1/alerts/status');
    return Response.json({
      status: 'gap',
      lastCheckedAt: 10,
      cursorAt: 20,
      gap: { from: 20, to: 30 },
    });
  });
  vi.stubGlobal('fetch', fetcher);
  const response = await GET(new Request('http://localhost/api/application/alerts/status'), {
    params: Promise.resolve({ path: ['alerts', 'status'] }),
  });
  expect(response.status).toBe(200);
  expect((await response.json()).status).toBe('gap');
});
it('omits JSON content-type for empty logout and delete requests', async () => {
  const fetcher = vi.fn(async (input: URL, init: RequestInit) => {
    expect(input.pathname).toMatch(/^\/v1\//);
    expect(new Headers(init.headers).has('content-type')).toBe(false);
    expect(init.body).toBeUndefined();
    return Response.json({});
  });
  vi.stubGlobal('fetch', fetcher);
  for (const [method, path, handler] of [
    ['POST', ['auth', 'logout'], POST],
    ['DELETE', ['alerts', '47773f32-dc99-4696-a4ab-e7c385f62900'], DELETE],
  ] as const) {
    const result = await handler(
      new Request('http://localhost/api/application/' + path.join('/'), {
        method,
        headers: { origin: 'http://localhost:3000' },
      }),
      { params: Promise.resolve({ path: [...path] }) },
    );
    expect(result.status).toBe(200);
  }
  expect(fetcher).toHaveBeenCalledTimes(2);
});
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
  const fetcher = vi.fn(async (input: URL, init: RequestInit) => {
    expect(input.pathname).toBe('/v1/alerts');
    expect(new Headers(init.headers).get('cookie')).toBe('whaledex_demo=abc');
    return new Response('{}', { headers });
  });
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
it('forwards repeat legacy alert imports through the same-origin proxy', async () => {
  const fetcher = vi.fn(async (input: URL) => {
    expect(input.pathname).toBe('/v1/alerts/import');
    return Response.json({ alerts: [], persistent: true });
  });
  vi.stubGlobal('fetch', fetcher);
  for (let index = 0; index < 2; index++) {
    const response = await POST(
      new Request('http://localhost/api/application/alerts/import', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: '[]',
      }),
      { params: Promise.resolve({ path: ['alerts', 'import'] }) },
    );
    expect(response.status).toBe(200);
  }
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('forwards account-scoped portfolio PnL queries through the same-origin proxy', async () => {
  const owner = '0x' + 'a'.repeat(64);
  const manager = '0x' + 'b'.repeat(64);
  const fetcher = vi.fn(async (input: URL) => {
    expect(input.pathname).toBe('/v1/portfolio/pnl');
    expect(input.searchParams.get('address')).toBe(owner);
    expect(input.searchParams.get('manager')).toBe(manager);
    expect(input.searchParams.has('unrelated')).toBe(false);
    return Response.json({});
  });
  vi.stubGlobal('fetch', fetcher);
  const response = await GET(
    new Request(
      `http://localhost/api/application/portfolio/pnl?address=${owner}&manager=${manager}&unrelated=x`,
    ),
    { params: Promise.resolve({ path: ['portfolio', 'pnl'] }) },
  );
  expect(response.status).toBe(200);
});

it('forwards the admin session cookie without exposing unrelated admin paths', async () => {
  const fetcher = vi.fn(async (input: URL, init: RequestInit) => {
    expect(input.pathname).toBe('/v1/admin/auth/verify');
    expect(new Headers(init.headers).get('cookie')).toBe('whaledex_demo=test');
    return Response.json(
      {},
      {
        headers: {
          'Set-Cookie':
            'whaledex_admin=token; Path=/api/application/admin; HttpOnly; SameSite=Strict',
        },
      },
    );
  });
  vi.stubGlobal('fetch', fetcher);
  const response = await POST(
    new Request('http://localhost:3000/api/application/admin/auth/verify', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', cookie: 'whaledex_demo=test' },
      body: '{}',
    }),
    { params: Promise.resolve({ path: ['admin', 'auth', 'verify'] }) },
  );
  expect(response.headers.getSetCookie()[0]).toContain('Path=/api/application/admin');
  expect(
    (
      await GET(new Request('http://localhost:3000/api/application/admin/users'), {
        params: Promise.resolve({ path: ['admin', 'users'] }),
      })
    ).status,
  ).toBe(404);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('rejects oversized admin bodies without sending them to the API', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const response = await POST(
    new Request('http://localhost:3000/api/application/admin/announcements', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body: 'x'.repeat(32769),
    }),
    { params: Promise.resolve({ path: ['admin', 'announcements'] }) },
  );
  expect(response.status).toBe(413);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(fetcher).not.toHaveBeenCalled();
});
