import { expect, it, vi } from 'vitest';
import { createAlertTradesReader } from './market-trades.js';

const rawTrade = (id: string, timestamp: number) => ({
  event_digest: id,
  timestamp,
  price: 2,
  base_volume: 1,
  type: 'buy',
});

it('splits full timestamp pages and returns a complete deduplicated range', async () => {
  const rows = [
    ...Array.from({ length: 60 }, (_, index) => rawTrade(`first-${index}`, 1_700_000_100_100)),
    ...Array.from({ length: 60 }, (_, index) => rawTrade(`second-${index}`, 1_700_000_101_100)),
  ];
  const read = vi.fn(async (input: URL | string) => {
    const url = new URL(String(input));
    const start = Number(url.searchParams.get('start_time')) * 1000;
    const end = Number(url.searchParams.get('end_time')) * 1000;
    const page = rows.filter((row) => row.timestamp >= start && row.timestamp < end).slice(0, 100);
    return Response.json(page);
  });
  const load = createAlertTradesReader(read as typeof fetch, () => 1_700_000_200_000);

  const result = await load({ from: 1_700_000_100_000, to: 1_700_000_102_000 });
  expect(result.complete).toBe(true);
  expect(result.cursorAt).toBe(1_700_000_102_000);
  expect(result.trades).toHaveLength(120);
  expect(read).toHaveBeenCalledTimes(3);
});

it('reports an unpageable one-second range instead of skipping a full page', async () => {
  const rows = Array.from({ length: 101 }, (_, index) =>
    rawTrade(`same-second-${index}`, 1_700_000_100_100),
  );
  const read = vi.fn(async () => Response.json(rows.slice(0, 100)));
  const load = createAlertTradesReader(read as typeof fetch, () => 1_700_000_101_000);

  const result = await load({ from: 1_700_000_100_000, to: 1_700_000_101_000 });
  expect(result.complete).toBe(false);
  expect(result.cursorAt).toBe(1_700_000_100_000);
  expect(result.gap).toEqual({ from: 1_700_000_100_000, to: 1_700_000_101_000 });
  expect(result.trades).toHaveLength(0);
});

it('keeps the request retryable when a split page fails', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        Array.from({ length: 100 }, (_, index) => rawTrade(`a-${index}`, 1_700_000_100_100)),
      ),
    )
    .mockRejectedValueOnce(new Error('indexer offline'));
  const load = createAlertTradesReader(read as typeof fetch, () => 1_700_000_102_000);

  await expect(load({ from: 1_700_000_100_000, to: 1_700_000_102_000 })).rejects.toThrow(
    'indexer offline',
  );
});
