import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SpotMarketHeader } from './spot-market-header';
import type { MarketSnapshot } from '../lib/deepbook';

const baseMarket = (): MarketSnapshot =>
  ({
    book: {
      bid_prices: [1.49],
      bid_quantities: [20],
      ask_prices: [1.51],
      ask_quantities: [20],
    },
    params: { lotSize: 0.1, minSize: 1 },
    updatedAt: Date.now(),
  }) as unknown as MarketSnapshot;

it('derives mid price, spread and freshness from the order book snapshot', () => {
  const now = Date.now();
  render(
    <SpotMarketHeader marketId="SUI_DBUSDC" market={baseMarket()} now={now} onRefresh={() => {}} />,
  );
  expect(screen.getByText('SUI / DBUSDC')).toBeInTheDocument();
  expect(screen.getByText('Giá giữa sổ lệnh').nextElementSibling).toHaveTextContent('1,5 DBUSDC');
  expect(screen.getByText('Chênh lệch mua/bán').nextElementSibling).toHaveTextContent('0,02');
  expect(screen.getByText('Cập nhật').nextElementSibling).not.toHaveTextContent('Dữ liệu cũ');
});

it('shows placeholders without a snapshot and flags stale book data', () => {
  const now = Date.now();
  const { rerender } = render(
    <SpotMarketHeader marketId="SUI_DBUSDC" now={now} onRefresh={() => {}} />,
  );
  expect(screen.getAllByText('—')).toHaveLength(3);

  rerender(
    <SpotMarketHeader
      marketId="SUI_DBUSDC"
      market={{ ...baseMarket(), updatedAt: now - 31_000 }}
      now={now}
      onRefresh={() => {}}
    />,
  );
  expect(screen.getByText('Cập nhật').nextElementSibling).toHaveTextContent('Dữ liệu cũ');
});

it('picks another allowlisted market from the searchable pair menu', () => {
  const onMarketChange = vi.fn();
  const onRefresh = vi.fn();
  render(
    <SpotMarketHeader
      marketId="SUI_DBUSDC"
      market={baseMarket()}
      now={Date.now()}
      onRefresh={onRefresh}
      onMarketChange={onMarketChange}
    />,
  );

  fireEvent.click(screen.getByRole('button', { name: /SUI \/ DBUSDC/ }));
  const menu = screen.getByRole('dialog', { name: 'Chọn cặp giao dịch' });
  expect(menu).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Tìm cặp giao dịch'), { target: { value: 'deep' } });
  expect(screen.getByText('DEEP / SUI')).toBeInTheDocument();
  expect(screen.queryByText('WAL / SUI')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Tìm cặp giao dịch'), { target: { value: 'deep/sui' } });
  fireEvent.click(screen.getByText('DEEP / SUI'));
  expect(onMarketChange).toHaveBeenCalledWith('DEEP_SUI');
  expect(screen.queryByRole('dialog', { name: 'Chọn cặp giao dịch' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Làm mới thị trường' }));
  expect(onRefresh).toHaveBeenCalledOnce();
});

it('returns focus to the pair button when Escape closes the picker', () => {
  render(
    <SpotMarketHeader
      marketId="SUI_DBUSDC"
      now={Date.now()}
      onRefresh={() => {}}
      onMarketChange={() => {}}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'SUI / DBUSDC' });
  fireEvent.click(trigger);
  const search = screen.getByLabelText('Tìm cặp giao dịch');
  expect(search).toHaveFocus();

  fireEvent.keyDown(search, { key: 'Escape' });
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('shows a guided empty state when the search matches nothing', () => {
  render(
    <SpotMarketHeader
      marketId="SUI_DBUSDC"
      now={Date.now()}
      onRefresh={() => {}}
      onMarketChange={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /SUI \/ DBUSDC/ }));
  fireEvent.change(screen.getByLabelText('Tìm cặp giao dịch'), { target: { value: 'xyz' } });
  expect(screen.getByText(/Không có cặp phù hợp với từ khóa xyz/)).toBeInTheDocument();
});
