import { expect, it, vi } from 'vitest';
import { createHistoryReader, historyBounds } from './history.js';
it('requests a finite bounded indexer window and does not claim complete history', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('[]'));
  await createHistoryReader(fetcher, () => 1760000000000)('0x' + '1'.repeat(64), 'orders');
  expect(fetcher.mock.calls[0]?.[0]).toContain('limit=50&start_time=');
  expect(historyBounds.pagination).toBe('bounded');
  expect(historyBounds.mayBeTruncated).toBe(true);
});
