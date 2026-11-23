import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LivePortfolio, formatRawAmount } from './live-portfolio';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('formats raw balances without losing integer precision', () => {
  expect(formatRawAmount('123456789123456789', 9)).toBe('123456789.123456789');
  expect(formatRawAmount('1', 9)).toBe('0.000000001');
});
it('loads actual wallet data and reports unavailable provider', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 })),
  );
  render(<LivePortfolio />);
  fireEvent.change(screen.getByLabelText('Địa chỉ ví Sui'), {
    target: { value: '0x' + 'a'.repeat(64) },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Đọc số dư' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Không đọc được danh mục Testnet');
});
