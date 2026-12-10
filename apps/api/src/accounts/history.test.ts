import { expect, it, vi } from 'vitest';
import { createHistoryReader, historyBounds } from './history.js';
it('requests a finite bounded indexer window and does not claim complete history', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('[]'));
  await createHistoryReader(fetcher, () => 1760000000000)('0x' + '1'.repeat(64), 'orders');
  expect(fetcher.mock.calls[0]?.[0]).toContain('limit=50&start_time=');
  expect(historyBounds.pagination).toBe('bounded');
  expect(historyBounds.mayBeTruncated).toBe(true);
});

it('requests maker, taker, and order history for the selected pool', async () => {
  const manager = '0x' + '1'.repeat(64);
  const fetcher = vi.fn<typeof fetch>(async () => new Response('[]'));
  const read = createHistoryReader(fetcher);
  await Promise.all([
    read(manager, 'orders', 'DEEP_SUI'),
    read(manager, 'maker', 'DEEP_SUI'),
    read(manager, 'taker', 'DEEP_SUI'),
  ]);
  const urls = fetcher.mock.calls.map(([url]) => new URL(String(url)));
  expect(urls.map((url) => url.pathname)).toEqual([
    '/orders/DEEP_SUI/' + manager,
    '/trades/DEEP_SUI',
    '/trades/DEEP_SUI',
  ]);
  expect(urls[1]!.searchParams.get('maker_balance_manager_id')).toBe(manager);
  expect(urls[2]!.searchParams.get('taker_balance_manager_id')).toBe(manager);
});

import { normalizeAccountHistory } from './history.js';

it('retains partial cancellation and assigns each fill to its correct manager and order', () => {
  const manager = `0x${'1'.repeat(64)}`;
  const other = `0x${'2'.repeat(64)}`;
  const trade = {
    event_digest: 'fill-1',
    digest: 'A'.repeat(44),
    timestamp: 1795758479238,
    price: 1.55,
    base_volume: 4,
    quote_volume: 6.2,
    taker_is_bid: false,
    maker_balance_manager_id: manager,
    taker_balance_manager_id: other,
    maker_order_id: '42',
    taker_order_id: '43',
    maker_fee: 0.03,
    taker_fee: 0.1,
    maker_fee_is_deep: true,
    taker_fee_is_deep: false,
  };
  const result = normalizeAccountHistory(
    manager,
    [
      {
        order_id: '42',
        balance_manager_id: manager,
        type: 'buy',
        current_status: 'canceled',
        price: 1.55,
        original_quantity: 10,
        filled_quantity: 4,
        remaining_quantity: 6,
        last_updated_at: 1795758479238,
      },
    ],
    [trade, trade],
    [trade],
  );
  expect(result.fills).toHaveLength(1);
  expect(result.fills[0]).toMatchObject({
    order: '42',
    role: 'maker',
    side: 'Mua',
    size: 4,
    fee: 0.03,
  });
  expect(result.orders[0]?.remaining_quantity).toBe(6);
});
