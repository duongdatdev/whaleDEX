import { env } from '../../../env';
export async function GET(request: Request) {
  const sequence = new URL(request.url).searchParams.get('checkpoint');
  if (sequence !== null && !/^\d{1,20}$/.test(sequence))
    return Response.json({ error: 'INVALID_CHECKPOINT' }, { status: 400 });
  try {
    const response = await fetch(
      new URL(
        `/v1/explorer/checkpoints${sequence === null ? '' : `/${sequence}`}`,
        env.NEXT_PUBLIC_API_URL,
      ),
      { cache: 'no-store', signal: AbortSignal.timeout(5000) },
    );
    return Response.json(await response.json(), { status: response.status });
  } catch {
    return Response.json({ error: 'EXPLORER_UNAVAILABLE' }, { status: 503 });
  }
}
