import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PriceAlerts } from './price-alerts';
import { DemoWalletProvider } from './demo-wallet';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('triggers labelled demo alerts using sample prices', () => {
  render(<PriceAlerts demo />, { wrapper: DemoWalletProvider });
  fireEvent.change(screen.getByLabelText('Ngưỡng giá (DBUSDC)'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu cảnh báo' }));
  fireEvent.click(screen.getByRole('button', { name: '2,5 DBUSDC' }));
  expect(screen.getByText(/Đã chạm ngưỡng ở 2,5 DBUSDC/)).toBeInTheDocument();
});
it('triggers a demo threshold from a Spot simulation tick', () => {
  render(<PriceAlerts demo />, { wrapper: DemoWalletProvider });
  fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng mô phỏng' }));
  fireEvent.change(screen.getByLabelText('Ngưỡng giá (DBUSDC)'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu cảnh báo' }));
  expect(screen.getByText('Đang theo dõi')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tiến một nhịp thị trường' }));
  expect(screen.getByText(/Đã chạm ngưỡng ở/)).toBeInTheDocument();
});
it('creates and deletes persistent alerts through the API', async () => {
  const alert = {
    id: '47773f32-dc99-4696-a4ab-e7c385f62900',
    direction: 'above',
    target: 2,
    createdAt: 1000,
  };
  const request = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/demo/session')) return Response.json({ mode: 'sandbox', persistent: true });
    return Response.json({ alerts: options?.method === 'POST' ? [alert] : [], persistent: true });
  });
  vi.stubGlobal('fetch', request);
  render(<PriceAlerts />, { wrapper: DemoWalletProvider });
  await screen.findByText('Chưa có cảnh báo nào.');
  fireEvent.change(screen.getByLabelText('Ngưỡng giá (DBUSDC)'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu cảnh báo' }));
  expect(await screen.findByText('Đang theo dõi')).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /Xóa cảnh báo/ })).not.toBeDisabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: /Xóa cảnh báo/ }));
  expect(await screen.findByText('Chưa có cảnh báo nào.')).toBeInTheDocument();
  expect(request.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(true);
});

it('imports the legacy browser alert list once and clears it only after success', async () => {
  const alert = {
    id: '47773f32-dc99-4696-a4ab-e7c385f62900',
    direction: 'above',
    target: 2,
    createdAt: 1000,
  };
  const raw = JSON.stringify([alert]);
  localStorage.setItem('whaledex:price-alerts:v1', raw);
  const request = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/demo/session')) return Response.json({ mode: 'sandbox', persistent: true });
    if (path.endsWith('/alerts/import')) expect(options?.method).toBe('POST');
    return Response.json({ alerts: [alert], persistent: true });
  });
  vi.stubGlobal('fetch', request);
  render(<PriceAlerts />, { wrapper: DemoWalletProvider });
  expect(await screen.findByText('Đang theo dõi')).toBeInTheDocument();
  expect(request.mock.calls.some(([path]) => path.endsWith('/alerts/import'))).toBe(true);
  expect(localStorage.getItem('whaledex:price-alerts:v1')).toBeNull();
});

it('shows an explicit backfill gap while an alert is still open', async () => {
  const alert = {
    id: '47773f32-dc99-4696-a4ab-e7c385f62900',
    direction: 'above',
    target: 2,
    createdAt: 1000,
  };
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/demo/session')) return Response.json({ mode: 'sandbox', persistent: true });
    if (path.endsWith('/alerts/status'))
      return Response.json({
        status: 'gap',
        lastCheckedAt: 2000,
        cursorAt: 3000,
        gap: { from: 3000, to: 4000 },
      });
    return Response.json({ alerts: [alert], persistent: true });
  });
  vi.stubGlobal('fetch', request);
  render(<PriceAlerts />, { wrapper: DemoWalletProvider });
  expect(await screen.findByText('Đang theo dõi')).toBeInTheDocument();
  expect(await screen.findByRole('status')).toHaveTextContent(/đang đọc bù giao dịch/i);
  expect(screen.getByRole('status')).toHaveTextContent(/cảnh báo có thể cập nhật chậm/i);
});
