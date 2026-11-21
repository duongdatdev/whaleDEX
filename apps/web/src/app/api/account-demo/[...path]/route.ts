async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (
    !['subaccounts', 'staking', 'earn'].includes(path[0] ?? '') ||
    path.some((part) => !/^[-a-zA-Z0-9]+$/.test(part))
  )
    return Response.json({ code: 'INVALID_PATH' }, { status: 400 });
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && origin !== new URL(request.url).origin)
    return Response.json({ code: 'ORIGIN_REJECTED' }, { status: 403 });
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  if (origin) headers.set('origin', origin);
  try {
    const response = await fetch(
      (process.env.API_ORIGIN ?? 'http://127.0.0.1:3001') +
        '/v1/demo/' +
        path.map(encodeURIComponent).join('/'),
      {
        method: request.method,
        headers,
        body: request.method === 'GET' ? undefined : await request.text(),
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      },
    );
    const outgoing = new Headers({
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    for (const cookie of response.headers.getSetCookie()) outgoing.append('Set-Cookie', cookie);
    return new Response(await response.text(), { status: response.status, headers: outgoing });
  } catch {
    return Response.json({ code: 'DEMO_API_UNAVAILABLE' }, { status: 503 });
  }
}
export const GET = proxy;
export const POST = proxy;
