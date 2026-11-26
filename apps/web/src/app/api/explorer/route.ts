import { env } from '../../../env';
import {
  checkpointNumberSchema,
  transactionDigestSchema,
  explorerAddressSchema,
} from '@whaledex/shared';
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q');
  const path =
    query === null
      ? '/checkpoints'
      : checkpointNumberSchema.safeParse(query).success
        ? `/checkpoints/${query}`
        : transactionDigestSchema.safeParse(query).success
          ? `/transaction/${query}`
          : explorerAddressSchema.safeParse(query).success
            ? `/wallet/${query}`
            : null;
  if (path === null) return Response.json({ error: 'INVALID_EXPLORER_QUERY' }, { status: 400 });
  try {
    const response = await fetch(new URL(`/v1/explorer${path}`, env.NEXT_PUBLIC_API_URL), {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return Response.json(await response.json(), { status: response.status });
  } catch {
    return Response.json({ error: 'EXPLORER_UNAVAILABLE' }, { status: 503 });
  }
}
