import {
  marketCandlesResponseSchema,
  marketTradesResponseSchema,
  marketIdSchema,
  spotIntervals,
} from '@whaledex/shared';
import { backendUrl } from '../../../lib/backend';

export async function GET(request: Request) {
  const interval = new URL(request.url).searchParams.get('interval');
  const market = marketIdSchema.safeParse(
    new URL(request.url).searchParams.get('market') ?? 'SUI_DBUSDC',
  );
  if (!market.success) return Response.json({ error: 'Unsupported market' }, { status: 400 });
  if (!spotIntervals.some((supported) => supported === interval))
    return Response.json({ error: 'Unsupported candle interval' }, { status: 400 });
  const results = await Promise.allSettled(
    ['candles', 'trades'].map(async (resource) => {
      const response = await fetch(
        backendUrl(`/v1/markets/${market.data}/${resource}?interval=${interval}`),
        { cache: 'no-store', signal: AbortSignal.timeout(5000) },
      );
      if (!response.ok) throw new Error('Market unavailable');
      return (
        resource === 'candles' ? marketCandlesResponseSchema : marketTradesResponseSchema
      ).parse(await response.json());
    }),
  );
  return Response.json({
    candles: results[0]?.status === 'fulfilled' ? results[0].value.data : null,
    trades: results[1]?.status === 'fulfilled' ? results[1].value.data : null,
    freshness: results.map((result) =>
      result.status === 'fulfilled'
        ? {
            status: result.value.status,
            sourceUpdatedAt: result.value.sourceUpdatedAt,
            fetchedAt: result.value.fetchedAt,
          }
        : { status: 'unavailable', sourceUpdatedAt: null },
    ),
  });
}
