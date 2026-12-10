import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { demoTickMs } from '../lib/demo-spot-market';
import { DemoMarketChart } from './demo-market-chart';
import { DemoWalletProvider } from './demo-wallet';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('updates Demo price, candle volume and order book together, and pauses on request', () => {
  vi.useFakeTimers();
  const { container } = render(<DemoMarketChart />, { wrapper: DemoWalletProvider });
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

it('reviews, cancels, and fills model orders using the same demo activity', () => {
  vi.useFakeTimers();
  render(<DemoMarketChart />, { wrapper: DemoWalletProvider });
  fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng mô phỏng' }));
  const place = (price: string, type = 'Limit') => {
    fireEvent.change(screen.getByLabelText('Loại lệnh'), { target: { value: type } });
    fireEvent.change(screen.getByLabelText('Số lượng (SUI)'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Giá giới hạn/), { target: { value: price } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại lệnh mẫu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt lệnh demo' }));
  };

  place('1');
  expect(screen.getByText(/Khả dụng: 100 SUI · 248 DBUSDC/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Hủy #1' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy #1' }));
  expect(screen.getByText(/Khả dụng: 100 SUI · 250 DBUSDC/)).toBeInTheDocument();
  place('2', 'Market');
  fireEvent.click(screen.getByRole('button', { name: 'Tiến một nhịp' }));
  expect(screen.getByText(/Khả dụng: 102 SUI/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Lịch sử khớp' }));
  expect(screen.getByText(/#2 · 2 SUI tại/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Lịch sử lệnh' }));
  expect(screen.getByText(/#1 .*Đã hủy/)).toBeInTheDocument();
  expect(screen.getByText(/#2 .*Đã khớp/)).toBeInTheDocument();
});
