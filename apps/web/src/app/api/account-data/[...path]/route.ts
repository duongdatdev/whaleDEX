import { env } from '../../../../env';
export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (path.some((part) => !/^[-a-zA-Z0-9]+$/.test(part)))
    return Response.json({ code: 'INVALID_PATH' }, { status: 400 });
  try {
    const response = await fetch(
      env.NEXT_PUBLIC_API_URL +
        '/v1/accounts/' +
        path.map(encodeURIComponent).join('/') +
        new URL(request.url).search,
      { cache: 'no-store', signal: AbortSignal.timeout(12000) },
    );
    return new Response(await response.text(), {
      status: response.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json({ code: 'ACCOUNT_API_UNAVAILABLE' }, { status: 503 });
  }
}
