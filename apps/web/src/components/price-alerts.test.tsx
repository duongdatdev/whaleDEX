import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PriceAlertMonitor, PriceAlerts } from './price-alerts';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('triggers demo alerts with sample prices without writing to browser storage', () => {
  render(<PriceAlerts demo />);
  fireEvent.change(screen.getByLabelText('Ngưỡng giá (DBUSDC)'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu cảnh báo' }));
  fireEvent.click(screen.getByRole('button', { name: '1,5 DBUSDC' }));
  expect(screen.getByText('Đang theo dõi')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '2,5 DBUSDC' }));
  fireEvent.click(screen.getByRole('button', { name: 'Đã chạm ngưỡng' }));
  expect(screen.getByText(/Đã chạm ngưỡng ở 2,5 DBUSDC/)).toBeInTheDocument();
  expect(localStorage.getItem('whaledex:price-alerts:v1')).toBeNull();
});

it('creates, restores, triggers and deletes a price alert', async () => {
  const threshold = 2;
  const fetchMarket = vi.fn().mockImplementation(() =>
    Promise.resolve(
      Response.json({
        trades: [
          { time: Date.now() - 60_000, price: 3 },
          { time: Date.now() + 500, price: threshold },
        ],
      }),
    ),
  );
  vi.stubGlobal('fetch', fetchMarket);

  const firstVisit = render(<PriceAlerts />);
  fireEvent.change(screen.getByLabelText('Ngưỡng giá (DBUSDC)'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu cảnh báo' }));
  expect(screen.getByText('Đang theo dõi')).toBeInTheDocument();
  firstVisit.unmount();

  render(
    <>
      <PriceAlerts />
      <PriceAlertMonitor />
    </>,
  );
  expect(await screen.findByText(/Đã chạm ngưỡng ở 2 DBUSDC/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '1 cảnh báo giá đã chạm ngưỡng' })).toHaveAttribute(
    'href',
    '/alerts',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Xóa cảnh báo/ }));
  await waitFor(() => expect(screen.getByText('Chưa có cảnh báo nào.')).toBeInTheDocument());
});
