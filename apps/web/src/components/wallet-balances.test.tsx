import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { WalletBalances } from './wallet-balances';

const state = vi.hoisted(() => ({ readAccountApi: vi.fn() }));
vi.mock('../lib/account-read-client', () => ({
  readAccountApi: state.readAccountApi,
}));

function SearchableBalances() {
  const [query, setQuery] = useState('');
  return (
    <>
      <label>
        Tìm token
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <WalletBalances refreshVersion={0} assetsView query={query} />
    </>
  );
}

beforeEach(() => {
  state.readAccountApi.mockReset().mockRejectedValue(new Error('Unavailable'));
});

it('shows unknown disconnected balances and searchable token rows with live market links', () => {
  render(<SearchableBalances />);

  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(7);
  expect(within(table).getByText('— DBUSDC')).toBeInTheDocument();
  expect(within(table).getAllByRole('link', { name: /Giao dịch/ })[0]).toHaveAttribute(
    'href',
    '/trade?market=SUI_DBUSDC',
  );
  expect(state.readAccountApi).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Tìm token'), { target: { value: 'wal' } });
  expect(within(table).getAllByRole('row')).toHaveLength(2);
  expect(within(table).getByText('WAL')).toBeInTheDocument();
  expect(within(table).queryByText('SUI')).not.toBeInTheDocument();
  expect(
    within(table)
      .getByRole('row', { name: /WALWalrus/ })
      .querySelector('a'),
  ).toHaveAttribute('href', '/trade?market=WAL_DBUSDC');
});

it('falls back to RPC balances for a connected wallet', async () => {
  const client = {
    core: {
      getBalance: vi.fn().mockResolvedValue({ balance: { balance: '50000000' } }),
    },
  };
  render(
    <WalletBalances owner={`0x${'1'.repeat(64)}`} client={client} refreshVersion={0} assetsView />,
  );

  expect(await screen.findByText('50 DBUSDC')).toBeInTheDocument();
  expect(client.core.getBalance).toHaveBeenCalledTimes(6);
});
