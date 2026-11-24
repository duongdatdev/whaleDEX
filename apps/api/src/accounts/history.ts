import { historyLimit, historyDays, type AccountHistoryMarket } from '@whaledex/shared';
export { normalizeAccountHistory } from '@whaledex/shared';
export const historyBounds = {
  source: 'DeepBook Testnet indexer',
  limitPerSource: historyLimit,
  windowDays: historyDays,
  pagination: 'bounded' as const,
  mayBeTruncated: true,
};
export function createHistoryReader(fetcher: typeof fetch = fetch, now = Date.now) {
  return async (
    manager: string,
    kind: 'orders' | 'maker' | 'taker',
    market: AccountHistoryMarket = 'SUI_DBUSDC',
  ) => {
    const query =
      'limit=' + historyLimit + '&start_time=' + (Math.floor(now() / 1000) - historyDays * 86400);
    const path = kind === 'orders' ? `/orders/${market}/${manager}` : `/trades/${market}`;
    const suffix = kind === 'orders' ? '' : '&' + kind + '_balance_manager_id=' + manager;
    const response = await fetcher(
      'https://deepbook-indexer.testnet.mystenlabs.com' + path + '?' + query + suffix,
      { cache: 'no-store', signal: AbortSignal.timeout(6000) },
    );
    if (!response.ok) throw new Error('History unavailable');
    return response.json() as Promise<unknown>;
  };
}
