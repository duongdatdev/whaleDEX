import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  render(<LivePortfolio owner={'0x' + 'a'.repeat(64)} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Không đọc được danh mục Testnet');
});

it('loads observed history only when enabled and supports 7 or 30 days', async () => {
  const owner = '0x' + 'a'.repeat(64);
  const fetcher = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.includes('/portfolio/history'))
      return Response.json({
        owner,
        scope: 'supported-wallet-tokens',
        quote: 'DBUSDC',
        requestedDays: url.includes('days=7') ? 7 : 30,
        recordedDays: 0,
        complete: false,
        pnl: null,
        snapshots: [],
      });
    return Response.json({
      network: 'testnet',
      owner,
      updatedAt: 100,
      balances: [
        { symbol: 'SUI', coinType: '0x2::sui::SUI', decimals: 9, raw: '123456789123456789' },
      ],
    });
  });
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(<LivePortfolio owner={owner} />);
  await screen.findByText('123456789.123456789');
  expect(fetcher.mock.calls.some(([url]) => String(url).includes('/portfolio/history'))).toBe(
    false,
  );
  rerender(<LivePortfolio owner={owner} historyEnabled />);
  expect(await screen.findByText('0/30 ngày')).toBeInTheDocument();
  rerender(<LivePortfolio owner={owner} historyEnabled showBalances={false} />);
  expect(screen.getByRole('region', { name: 'Lịch sử định giá ví' })).toBeInTheDocument();
  expect(screen.queryByText('123456789.123456789')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Khoảng thời gian lịch sử'), { target: { value: '7' } });
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(
        ([url]) => String(url).includes('/portfolio/history') && String(url).includes('days=7'),
      ),
    ).toBe(true),
  );
});

it('shows the currently valued portion and names balances missing reference prices', async () => {
  const owner = '0x' + 'b'.repeat(64);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        network: 'testnet',
        owner,
        updatedAt: 100,
        balances: [
          { symbol: 'SUI', coinType: '0x2::sui::SUI', decimals: 9, raw: '1000000000' },
          { symbol: 'WAL', coinType: '0xwal::wal::WAL', decimals: 9, raw: '2000000000' },
        ],
        valuation: {
          quote: 'DBUSDC',
          asOf: 100,
          partialValue: 2.5,
          valuedAssets: 1,
          totalAssets: 2,
          missingPrices: [{ symbol: 'WAL', raw: '2000000000', decimals: 9 }],
        },
      }),
    ),
  );
  render(<LivePortfolio owner={owner} />);
  expect(await screen.findByText(/2,5 DBUSDC/)).toBeInTheDocument();
  expect(screen.getByText('Có giá tham chiếu').nextElementSibling).toHaveTextContent('1/2');
  expect(screen.getByText('Thiếu giá · WAL')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Thiếu giá · WAL'));
  expect(screen.getByRole('row', { name: /WAL 2 Chưa có/ })).toBeInTheDocument();
});

it('does not plot a zero point when every positive balance is missing a price', async () => {
  const owner = '0x' + 'c'.repeat(64);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) =>
      String(input).includes('/portfolio/history')
        ? Response.json({
            owner,
            scope: 'supported-wallet-tokens',
            quote: 'DBUSDC',
            requestedDays: 30,
            recordedDays: 1,
            complete: false,
            pnl: null,
            snapshots: [
              {
                time: 100,
                value: null,
                partialValue: 0,
                valuedAssets: 0,
                totalAssets: 1,
                missingPrices: ['WAL'],
                source: 'observed',
              },
            ],
          })
        : Response.json({
            network: 'testnet',
            owner,
            updatedAt: 100,
            balances: [{ symbol: 'WAL', coinType: '0xwal::wal::WAL', decimals: 9, raw: '1' }],
          }),
    ),
  );
  render(<LivePortfolio owner={owner} historyEnabled />);
  await screen.findByText(/1\/30 ngày/);
  expect(screen.queryByRole('img', { name: /Giá trị DBUSDC/ })).not.toBeInTheDocument();
});

it('includes time for every history row so same-day snapshots are distinguishable', async () => {
  const owner = '0x' + 'd'.repeat(64);
  const first = Date.UTC(2026, 1, 4, 10, 15);
  const second = Date.UTC(2026, 1, 4, 16, 45);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) =>
      String(input).includes('/portfolio/history')
        ? Response.json({
            owner,
            scope: 'supported-wallet-tokens',
            quote: 'DBUSDC',
            requestedDays: 30,
            recordedDays: 2,
            complete: true,
            pnl: null,
            snapshots: [first, second].map((time, index) => ({
              time,
              value: index + 1,
              missingPrices: [],
              source: 'observed',
            })),
          })
        : Response.json({ network: 'testnet', owner, updatedAt: second, balances: [] }),
    ),
  );

  render(<LivePortfolio owner={owner} historyEnabled showBalances={false} />);
  await screen.findByText('2/30 ngày');
  const times = screen.getAllByRole('time');
  expect(times).toHaveLength(2);
  expect(times[0]!).toHaveTextContent(/\d{2}:\d{2}/);
  expect(times[1]!).toHaveTextContent(/\d{2}:\d{2}/);
  expect(times[0]!.getAttribute('dateTime')).not.toBe(times[1]!.getAttribute('dateTime'));
});
