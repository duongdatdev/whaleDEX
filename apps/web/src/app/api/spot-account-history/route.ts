import {
  historyDays,
  historyLimit,
  managerId,
  normalizeAccountHistory,
} from '../../../lib/spot-account-history';

const indexer = 'https://deepbook-indexer.testnet.mystenlabs.com';
const market = 'SUI_DBUSDC';

async function read(path: string) {
  const response = await fetch(`${indexer}${path}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('DeepBook history unavailable');
  return response.json() as Promise<unknown>;
}

export async function GET(request: Request) {
  const manager = managerId.safeParse(new URL(request.url).searchParams.get('manager'));
  if (!manager.success) return Response.json({ error: 'Invalid BalanceManager' }, { status: 400 });
  const query = `limit=${historyLimit}&start_time=${Math.floor(Date.now() / 1000) - historyDays * 86400}`;
  try {
    const [orders, maker, taker] = await Promise.all([
      read(`/orders/${market}/${manager.data}?${query}`),
      read(`/trades/${market}?${query}&maker_balance_manager_id=${manager.data}`),
      read(`/trades/${market}?${query}&taker_balance_manager_id=${manager.data}`),
    ]);
    return Response.json(normalizeAccountHistory(manager.data, orders, maker, taker));
  } catch {
    return Response.json({ error: 'DeepBook history unavailable' }, { status: 502 });
  }
}
