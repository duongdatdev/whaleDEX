import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PortfolioPnlPanel } from './connected-portfolio';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('selects a verified manager and displays account-scoped PnL with coverage gaps', async () => {
  const owner = '0x' + 'a'.repeat(64);
  const managers = ['0x' + 'b'.repeat(64), '0x' + 'c'.repeat(64)];
  const fetcher = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.includes('/api/account-data/'))
      return Response.json({
        network: 'testnet',
        managers: managers.map((id) => ({
          id,
          owner,
          network: 'testnet',
          packageOriginalId: '0x' + 'd'.repeat(64),
        })),
      });
    if (url.includes('/demo/session')) return Response.json({ mode: 'sandbox' });
    const managerId = new URL(
      'http://local' + url.slice(url.indexOf('/portfolio/pnl')),
    ).searchParams.get('manager');
    return Response.json({
      owner,
      managerId,
      network: 'testnet',
      quote: 'DBUSDC',
      scope: 'balance-manager:spot',
      updatedAt: 10,
      realized: null,
      unrealized: 2,
      currentValue: 10,
      ...(managerId === managers[1] && {
        estimate: {
          realized: 0.25,
          unrealized: null,
          currentValue: null,
          suiAsOf: 1,
          deepAsOf: null,
          usesTransferBasis: true,
        },
      }),
      coverage: {
        observedFills: 4,
        mayBeTruncated: true,
        outsideTransfersKnown: false,
        activityAvailable: true,
        activityMayBeTruncated: true,
        observedActivity: 8,
        managerTransfers: 1,
        walletSwaps: 2,
        externalTransfers: 1,
        unclassifiedActivity: 1,
        walletGasSuiRaw: '100000000',
        unsupportedMarkets: ['DBTC_DBUSDC'],
        unknownBasisAssets: ['SUI', 'WAL'],
        unpricedFees: 0,
        complete: false,
        reasons: ['Some SUI balance has no observed FIFO acquisition basis.'],
      },
    });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<PortfolioPnlPanel owner={owner} />);
  expect(await screen.findByText('Chưa đủ dữ liệu')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Độ phủ và giả định tính PnL'));
  expect(screen.getByText('4', { exact: true })).toBeInTheDocument();
  expect(screen.getByText(/Cặp chưa đủ dữ liệu để quy đổi PnL: DBTC\/DBUSDC/)).toBeInTheDocument();
  expect(screen.getByText(/Token chưa xác minh đủ giá vốn: SUI, WAL/)).toBeInTheDocument();
  expect(screen.getByText('Swap').nextElementSibling).toHaveTextContent('2');
  fireEvent.change(screen.getByLabelText('Tài khoản DeepBook để tính PnL'), {
    target: { value: managers[1] },
  });
  await waitFor(() =>
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('manager=' + managers[1]))).toBe(
      true,
    ),
  );
  expect(await screen.findByText('≈ 0,25 DBUSDC (ước tính)')).toBeInTheDocument();
  expect(screen.getByText('Giá vốn token nạp').nextElementSibling).toHaveTextContent(
    'Ước tính tại thời điểm nạp',
  );
  expect(screen.getByText(/Token chưa xác minh đủ giá vốn: SUI, WAL/)).toBeInTheDocument();
});
