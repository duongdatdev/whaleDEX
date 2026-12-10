export async function GET(request: Request, context: { params: Promise<{ digest: string }> }) {
  const { digest } = await context.params;
  const owner = new URL(request.url).searchParams.get('owner');
  if (!/^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(digest) || !owner || !/^0x[a-fA-F0-9]{64}$/.test(owner))
    return Response.json({ code: 'INVALID_TRANSACTION' }, { status: 400 });
  try {
    const response = await fetch(
      (process.env.API_ORIGIN ?? 'http://127.0.0.1:3001') +
        '/v1/transactions/' +
        digest +
        '?owner=' +
        owner,
      { cache: 'no-store', signal: AbortSignal.timeout(12000) },
    );
    return new Response(await response.text(), {
      status: response.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json(
      { status: 'unknown', code: 'TRANSACTION_SOURCE_UNAVAILABLE' },
      { status: 503 },
    );
  }
}
