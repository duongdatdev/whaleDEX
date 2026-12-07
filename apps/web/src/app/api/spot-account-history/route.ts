import { accountHistoryMarketSchema, spotHistoryResponseSchema } from '@whaledex/shared';
import { managerId } from '../../../lib/spot-account-history';
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const manager = managerId.safeParse(query.get('manager'));
  const owner = managerId.safeParse(query.get('owner'));
  const market = accountHistoryMarketSchema.safeParse(query.get('market') ?? 'SUI_DBUSDC');
  if (!manager.success || !owner.success || !market.success)
    return Response.json({ code: 'INVALID_ACCOUNT' }, { status: 400 });
  const base =
    (process.env.API_ORIGIN ?? 'http://127.0.0.1:3001') +
    '/v1/accounts/' +
    owner.data +
    '/managers/' +
    manager.data;
  async function read(path: string) {
    const response = await fetch(
      base + path + (path.includes('?') ? '&' : '?') + `market=${market.data}`,
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!response.ok) throw new Error('History unavailable');
    return response.json();
  }
  try {
    const history = await read('/history');
    const fills = [];
    let page: number | null = 1;
    while (page !== null) {
      const data = await read('/fills?page=' + page);
      fills.push(...data.fills);
      const next = data.nextPage;
      if (next !== null && (!Number.isInteger(next) || next !== page + 1 || next > 5))
        throw new Error('Invalid bounded page');
      page = next;
    }
    return Response.json(
      {
        ...spotHistoryResponseSchema.parse({
          ...history,
          fills: [...new Map(fills.map((fill) => [fill.id, fill])).values()],
        }),
        bounds: history.bounds,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json({ code: 'HISTORY_SOURCE_UNAVAILABLE' }, { status: 503 });
  }
}
