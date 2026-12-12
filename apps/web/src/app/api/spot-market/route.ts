import {
  marketCandlesResponseSchema,
  marketTradesResponseSchema,
  marketIdSchema,
  spotIntervals,
} from '@whaledex/shared';
import {
  backendUrl,
  createFixedWindowLimiter,
  createMarketReadCache,
  marketClientKey,
} from '../../../lib/backend';

const readMarket = createMarketReadCache();
const limitMarketClient = createFixedWindowLimiter({ limit: 120, windowMs: 60_000 });

class MarketReadError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter: string | null,
  ) {
    super('Market read failed');
  }
}

export async function GET(request: Request) {
  const client = marketClientKey(request);
  const allowance = client ? limitMarketClient(client) : null;
  if (allowance && !allowance.allowed)
    return Response.json(
      { error: 'MARKET_RATE_LIMIT', message: 'Đã vượt giới hạn đọc dữ liệu thị trường.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'private, no-store',
          'Retry-After': String(allowance.retryAfter),
        },
      },
    );
  const interval = new URL(request.url).searchParams.get('interval');
  const market = marketIdSchema.safeParse(
    new URL(request.url).searchParams.get('market') ?? 'SUI_DBUSDC',
  );
  if (!market.success) return Response.json({ error: 'Unsupported market' }, { status: 400 });
  if (!spotIntervals.some((supported) => supported === interval))
    return Response.json({ error: 'Unsupported candle interval' }, { status: 400 });
  let apiOrigin: URL;
  try {
    apiOrigin = backendUrl('/');
  } catch {
    return Response.json({ error: 'Market source is unavailable.' }, { status: 503 });
  }
  const results = await Promise.allSettled(
    (['candles', 'trades'] as const).map(async (resource) => {
      const url = new URL(`/v1/markets/${market.data}/${resource}?interval=${interval}`, apiOrigin);
      return readMarket(url.toString(), async () => {
        const response = await fetch(url, {
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok)
          throw new MarketReadError(response.status, response.headers.get('retry-after'));
        return (
          resource === 'candles' ? marketCandlesResponseSchema : marketTradesResponseSchema
        ).parse(await response.json());
      });
    }),
  );
  const limited = results.find(
    (result) =>
      result.status === 'rejected' &&
      result.reason instanceof MarketReadError &&
      result.reason.status === 429,
  );
  const headers = new Headers({ 'Cache-Control': 'private, no-store' });
  if (limited?.status === 'rejected' && limited.reason.retryAfter)
    headers.set('Retry-After', limited.reason.retryAfter);
  return Response.json(
    {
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
    },
    { status: limited ? 429 : 200, headers },
  );
}
