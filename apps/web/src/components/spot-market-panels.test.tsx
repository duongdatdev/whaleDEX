import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SpotMarketPanels } from './spot-market-panels';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
  const { rerender } = render(<SpotMarketPanels live depth={null} market={null} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  rerender(<SpotMarketPanels live liveFills={[fill]} depth={null} market={null} />);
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

  render(<SpotMarketPanels depth={null} market={null} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByRole('img', { name: /Giá OHLC/ })).toBeInTheDocument();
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
