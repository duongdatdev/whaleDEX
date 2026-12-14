import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConnectedPortfolio, PortfolioPnlPanel } from './connected-portfolio';

const mocks = vi.hoisted(() => ({
  account: { address: '0x' + 'a'.repeat(64) },
  sign: vi.fn(),
  request: vi.fn(),
}));

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useDAppKit: () => ({ signPersonalMessage: mocks.sign }),
}));
vi.mock('../lib/application-client', () => ({ applicationRequest: mocks.request }));
vi.mock('./live-portfolio', () => ({
  LivePortfolio: ({ historyEnabled }: { historyEnabled?: boolean }) => (
    <p>{historyEnabled ? 'Đã bật lịch sử' : 'Chưa bật lịch sử'}</p>
  ),
  formatRawAmount: (amount: string) => amount,
}));

beforeEach(() => {
  mocks.account = { address: '0x' + 'a'.repeat(64) };
  mocks.sign.mockReset();
  mocks.request.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 401 })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('asks for a personal signature only after opt-in and revokes the session on request', async () => {
  mocks.request.mockImplementation(async (path: string) => {
    if (path === 'auth/challenge')
      return Response.json({ nonce: 'f'.repeat(64), message: 'Sign me' });
    return Response.json({ address: mocks.account.address, expiresAt: Date.now() + 60_000 });
  });
  mocks.sign.mockResolvedValue({ signature: 'signed' });
  render(<ConnectedPortfolio />);
  expect(mocks.sign).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Bật lịch sử ví' }));
  await screen.findByText('Đã bật lịch sử');
  expect(mocks.sign).toHaveBeenCalledWith({
    account: mocks.account,
    message: new TextEncoder().encode('Sign me'),
  });
  fireEvent.click(screen.getByRole('button', { name: 'Tắt lịch sử ví' }));
  await screen.findByText('Chưa bật lịch sử');
  expect(mocks.request).toHaveBeenCalledWith(
    'auth/logout',
    expect.objectContaining({ method: 'POST' }),
  );
});

it('does not restore a session owned by the previously selected wallet', async () => {
  const old = mocks.account.address;
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    void input;
    return Response.json({ address: old, expiresAt: Date.now() + 60_000 });
  });
  vi.stubGlobal('fetch', fetcher);
  const view = render(<ConnectedPortfolio />);
  await screen.findByText('Đã bật lịch sử');
  mocks.account = { address: '0x' + 'b'.repeat(64) };
  view.rerender(<ConnectedPortfolio />);
  await waitFor(() =>
    expect(
      fetcher.mock.calls.filter(([input]) => String(input).includes('/auth/session')),
    ).toHaveLength(2),
  );
  expect(screen.getByText('Chưa bật lịch sử')).toBeInTheDocument();
});

it('refreshes the selected account on focus and keeps the last result visible during the read', async () => {
  const owner = mocks.account.address;
  const managerId = '0x' + 'c'.repeat(64);
  vi.stubGlobal('fetch', async () =>
    Response.json({
      network: 'testnet',
      managers: [{ id: managerId, owner, network: 'testnet', packageOriginalId: managerId }],
    }),
  );
  const result = (observedFills: number) =>
    Response.json({
      owner,
      managerId,
      network: 'testnet',
      quote: 'DBUSDC',
      scope: 'balance-manager:spot',
      updatedAt: Date.now(),
      realized: 0,
      unrealized: null,
      currentValue: null,
      coverage: {
        observedFills,
        mayBeTruncated: false,
        outsideTransfersKnown: false,
        activityAvailable: true,
        activityMayBeTruncated: false,
        observedActivity: 0,
        managerTransfers: 0,
        walletSwaps: 0,
        externalTransfers: 0,
        unclassifiedActivity: 0,
        walletGasSuiRaw: '0',
        unsupportedMarkets: [],
        unknownBasisAssets: [],
        unpricedFees: 0,
        complete: false,
        reasons: [],
      },
    });
  let resolveRefresh!: (response: Response) => void;
  mocks.request.mockResolvedValueOnce(result(0)).mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        resolveRefresh = resolve;
      }),
  );
  render(<PortfolioPnlPanel owner={owner} />);
  await screen.findByText('Lệnh khớp đã xác minh');
  expect(screen.getByText('Lệnh khớp đã xác minh').nextElementSibling).toHaveTextContent('0');
  fireEvent.focus(window);
  expect(screen.getByText('Lệnh khớp đã xác minh').nextElementSibling).toHaveTextContent('0');
  resolveRefresh(result(1));
  await waitFor(() =>
    expect(screen.getByText('Lệnh khớp đã xác minh').nextElementSibling).toHaveTextContent('1'),
  );
});
