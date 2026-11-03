import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { demoTickMs } from '../lib/demo-spot-market';
import { DemoMarketChart } from './demo-market-chart';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('updates Demo price, candle volume and order book together, and pauses on request', () => {
  vi.useFakeTimers();
  const { container } = render(<DemoMarketChart />);
  const tape = screen.getByRole('table', { name: 'Lượt khớp giả lập' });
  const book = screen.getByRole('table', { name: 'Sổ lệnh giả lập' });
  const lastPrice = () => book.querySelector('.demo-book-last strong')?.textContent;
  const lastFill = () => within(tape).getAllByRole('row')[1]?.textContent;
  const closingPrice = () => container.querySelector('.spot-last-price-label')?.textContent;
  const currentVolume = () => screen.getByText('Vol').parentElement?.textContent;
  const snapshot = () => [
    lastPrice(),
    lastFill(),
    closingPrice(),
    currentVolume(),
    book.textContent,
  ];
  const before = snapshot();

  act(() => vi.advanceTimersByTime(demoTickMs));
  const after = snapshot();
  after.forEach((value, index) => expect(value).not.toBe(before[index]));
  expect(lastFill()).toContain(lastPrice());
  expect(Number(lastPrice()?.replace(',', '.'))).toBe(Number(closingPrice()?.replace(',', '.')));
  expect(screen.getByRole('img', { name: /giả lập/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng mô phỏng' }));
  act(() => vi.advanceTimersByTime(demoTickMs * 5));
  expect(snapshot()).toEqual(after);
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục mô phỏng' }));
  act(() => vi.advanceTimersByTime(demoTickMs));
  expect(snapshot()).not.toEqual(after);
});
