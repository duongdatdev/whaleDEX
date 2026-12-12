import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SpotMarketPanels } from './spot-market-panels';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps the empty-history message for stale feeds without source data and warns for old data', async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          candles: [],
          trades: [],
          freshness: [
            { status: 'stale', sourceUpdatedAt: null },
            { status: 'stale', sourceUpdatedAt: null },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          candles: [],
          trades: [],
          freshness: [
            { status: 'stale', sourceUpdatedAt: 1000 },
            { status: 'stale', sourceUpdatedAt: 1000 },
          ],
        }),
      ),
  );

  render(<SpotMarketPanels depth={null} book={null} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByText('Chưa có giao dịch trong khung dữ liệu này.')).toBeInTheDocument();
  expect(screen.queryByText('Dữ liệu nguồn đã cũ · Đang làm mới')).not.toBeInTheDocument();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(screen.getByText('Dữ liệu nguồn đã cũ · Đang làm mới')).toBeInTheDocument();
});

it('draws a streamed fill immediately and counts its volume once after the indexer catches up', async () => {
  vi.useFakeTimers();
  const candle = { time: 1796515200000, open: 1, high: 2, low: 1, close: 2, volume: 4 };
  const fill = { id: 'next', time: candle.time + 5000, price: 3, size: 2, side: 'buy' as const };
  const fetchMarket = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ candles: [candle], trades: [] }))
    .mockResolvedValueOnce(
      Response.json({ candles: [{ ...candle, close: 3, high: 3, volume: 6 }], trades: [fill] }),
    );
  vi.stubGlobal('fetch', fetchMarket);
  const { rerender } = render(<SpotMarketPanels live depth={null} book={null} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  rerender(<SpotMarketPanels live liveFills={[fill]} depth={null} book={null} />);
  fireEvent.click(screen.getByText('Khớp gần'));
  expect(fetchMarket).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('cell', { name: 'Mua 3 DBUSDC' })).toBeInTheDocument();
  expect(screen.getByText('Vol').parentElement).toHaveTextContent('Vol 6');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30_000);
  });
  expect(screen.getAllByRole('cell', { name: 'Mua 3 DBUSDC' })).toHaveLength(1);
  expect(screen.getByText('Vol').parentElement).toHaveTextContent('Vol 6');
});

it('refreshes candles and fills in place, retaining the last snapshot during an outage', async () => {
  vi.useFakeTimers();
  const candle = { time: 1796515200000, open: 1, high: 3, low: 1, close: 2, volume: 4 };
  const fill = { id: 'event', time: 1796577413045, price: 2, size: 0.4, side: 'buy' };
  const fetchMarket = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ candles: [candle], trades: [fill] }))
    .mockResolvedValueOnce(
      Response.json({ candles: [{ ...candle, close: 3 }], trades: [{ ...fill, price: 3 }] }),
    )
    .mockResolvedValueOnce(Response.json({ candles: null, trades: null }));
  vi.stubGlobal('fetch', fetchMarket);

  render(<SpotMarketPanels depth={null} book={null} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByRole('img', { name: /Giá OHLC/ })).toBeInTheDocument();
  fireEvent.click(screen.getByText('Khớp gần'));
  expect(screen.getByRole('cell', { name: 'Mua 2 DBUSDC' })).toBeInTheDocument();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(fetchMarket).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('cell', { name: 'Mua 3 DBUSDC' })).toBeInTheDocument();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(screen.getByRole('cell', { name: 'Mua 3 DBUSDC' })).toBeInTheDocument();
  expect(screen.getByText(/Mất kết nối nguồn nến/)).toBeInTheDocument();
});

it('keeps indexed candles visible when only the trade feed fails', async () => {
  const candle = { time: 1796515200000, open: 1, high: 2, low: 1, close: 2, volume: 4 };
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ candles: [candle], trades: null })),
  );
  render(
    <SpotMarketPanels
      depth={null}
      liveFills={[{ id: 'fill', time: candle.time, price: 2, size: 2, side: 'buy' }]}
    />,
  );
  expect(await screen.findByRole('img', { name: /Giá OHLC/ })).toBeInTheDocument();
  expect(screen.getByText('Vol').parentElement).toHaveTextContent('Vol 4');
});

it('waits for Retry-After after a 429 instead of polling on the regular five-second timer', async () => {
  vi.useFakeTimers();
  const fetchMarket = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        { error: 'MARKET_RATE_LIMIT' },
        { status: 429, headers: { 'Retry-After': '23' } },
      ),
    )
    .mockResolvedValueOnce(Response.json({ candles: [], trades: [] }));
  vi.stubGlobal('fetch', fetchMarket);
  render(<SpotMarketPanels depth={null} book={null} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(fetchMarket).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('status')).toHaveTextContent('Thử lại sau 23 giây');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(fetchMarket).toHaveBeenCalledTimes(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(18_000);
  });
  expect(fetchMarket).toHaveBeenCalledTimes(2);
});
