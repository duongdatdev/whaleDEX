const allowed =
  /^(?:status|demo\/session|auth\/(?:challenge|verify|session|logout)|admin\/(?:auth\/(?:challenge|verify|session|logout)|console|announcements)|announcements|alerts(?:\/(?:status|[a-f0-9-]{36}|import))?|portfolio(?:\/(?:history|pnl))?|points(?:\/checkin)?|wallet\/referrals(?:\/(?:create|redeem))?|activity-leaderboard|demo\/(?:points|referrals|claim|outcomes)(?:\/[a-z0-9-]+)*)$/;

async function readAdminBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return body + decoder.decode();
    size += value.byteLength;
    if (size > 32768) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const endpoint = path.join('/');
  if (!allowed.test(endpoint))
    return Response.json(
      { error: 'Unknown service' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  if (
    request.method !== 'GET' &&
    request.headers.get('origin') !== (process.env.APP_ORIGIN ?? 'http://localhost:3000')
  )
    return Response.json(
      { error: 'Origin rejected' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  try {
    const origin = new URL(process.env.API_ORIGIN ?? 'http://127.0.0.1:3001');
    if (
      !['http:', 'https:'].includes(origin.protocol) ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/'
    )
      throw new Error('Invalid API origin');
    const destination = new URL(`/v1/${endpoint}`, origin);
    const query = new URL(request.url).searchParams;
    for (const key of ['address', 'manager', 'days', 'category', 'period']) {
      const value = query.get(key);
      if (value !== null) destination.searchParams.set(key, value);
    }
    const body =
      request.method === 'GET'
        ? undefined
        : endpoint.startsWith('admin/')
          ? await readAdminBody(request)
          : await request.text();
    if (body === null)
      return Response.json(
        { error: 'Request body too large' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } },
      );
    const headers = new Headers();
    if (body) headers.set('Content-Type', 'application/json');
    for (const key of ['cookie', 'origin']) {
      const value = request.headers.get(key);
      if (value) headers.set(key, value);
    }
    const response = await fetch(destination, {
      method: request.method,
      headers,
      body: body || undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    const resultHeaders = new Headers({
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    for (const cookie of response.headers.getSetCookie())
      resultHeaders.append('Set-Cookie', cookie);
    return new Response(await response.text(), { status: response.status, headers: resultHeaders });
  } catch {
    return Response.json(
      { error: 'Application service unavailable. Try again.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
