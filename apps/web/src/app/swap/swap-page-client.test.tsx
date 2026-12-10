import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { SwapPageClient } from './swap-page-client';

vi.mock('../../components/wallet-loader', () => ({
  WalletLoader: ({
    marketId,
    onMarketChange,
  }: {
    marketId: string;
    onMarketChange: (marketId: 'SUI_DBUSDC' | 'DEEP_SUI') => void;
  }) => (
    <select
      aria-label="Cặp giao dịch"
      value={marketId}
      onChange={(event) => onMarketChange(event.target.value as 'SUI_DBUSDC' | 'DEEP_SUI')}
    >
      <option value="SUI_DBUSDC">SUI / DBUSDC</option>
      <option value="DEEP_SUI">DEEP / SUI</option>
    </select>
  ),
}));

beforeEach(() => {
  window.history.replaceState(null, '', '/swap');
});

it('keeps the selected market in the URL and removes the default parameter', () => {
  render(<SwapPageClient initialMarketId="SUI_DBUSDC" />);

  fireEvent.change(screen.getByRole('combobox', { name: 'Cặp giao dịch' }), {
    target: { value: 'DEEP_SUI' },
  });
  expect(window.location.search).toBe('?market=DEEP_SUI');

  fireEvent.change(screen.getByRole('combobox', { name: 'Cặp giao dịch' }), {
    target: { value: 'SUI_DBUSDC' },
  });
  expect(window.location.search).toBe('');
});
