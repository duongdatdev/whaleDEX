import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { BalanceManagerPanel } from './balance-manager-panel';
import { MARKET } from '../lib/deepbook';

const mocks = vi.hoisted(() => {
  const firstOwner = `0x${'1'.repeat(64)}`;
  const firstManager = `0x${'3'.repeat(64)}`;
  const secondOwner = `0x${'2'.repeat(64)}`;
  const sign = vi.fn();
  const wait = vi.fn();
  const getBalance = vi.fn();
  const findManagers = vi.fn();
  const readPortfolio = vi.fn();
  const prepareDeposit = vi.fn();
  const prepareWithdrawal = vi.fn();
  const readOpenOrders = vi.fn();
  const prepareCancelOrder = vi.fn();
  const prepareLimitOrder = vi.fn();
  return {
    firstOwner,
    firstManager,
    secondOwner,
    account: { address: firstOwner, chains: ['sui:testnet'] } as {
      address: string;
      chains: string[];
    } | null,
    network: 'testnet',
    client: {
      network: 'testnet',
      core: { getBalance, waitForTransaction: wait },
    },
    sign,
    wait,
    getBalance,
    findManagers,
    readPortfolio,
    prepareDeposit,
    prepareWithdrawal,
    readOpenOrders,
    prepareCancelOrder,
    prepareLimitOrder,
  };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => mocks.client,
  useCurrentNetwork: () => mocks.network,
  useDAppKit: () => ({
    signAndExecuteTransaction: mocks.sign,
    stores: {
      $connection: { get: () => ({ account: mocks.account }) },
      $currentNetwork: { get: () => mocks.network },
    },
  }),
}));

vi.mock('../lib/balance-manager', () => ({
  findOwnedBalanceManagers: mocks.findManagers,
  prepareBalanceManagerDeposit: mocks.prepareDeposit,
  prepareBalanceManagerWithdrawal: mocks.prepareWithdrawal,
  readBalanceManagerPortfolio: mocks.readPortfolio,
}));

vi.mock('../lib/open-orders', () => ({
  readOpenOrders: mocks.readOpenOrders,
  prepareCancelOrder: mocks.prepareCancelOrder,
}));

vi.mock('../lib/limit-order', () => ({ prepareLimitOrder: mocks.prepareLimitOrder }));
vi.mock('./limit-order-panel', () => ({ LimitOrderPanel: () => null }));

function portfolio(owner = mocks.firstOwner, managerId = mocks.firstManager) {
  return {
    owner,
    managerId,
    updatedAt: Date.now(),
    available: {
      SUI: 2_500_000_000n,
      DBUSDC: 20_000_000n,
      DEEP: 4_000_000n,
      DBUSDT: 5_000_000n,
      WAL: 6_000_000_000n,
      DBTC: 7_000_000n,
    },
    locked: { SUI: 100_000_000n, DBUSDC: 2_000_000n, DEEP: 300_000n },
    settled: { SUI: 50_000_000n, DBUSDC: 1_000_000n, DEEP: 20_000n },
  };
}

function prepared(
  action: 'deposit' | 'withdraw',
  coinKey: 'SUI' | 'DBUSDC' | 'DEEP',
  amount: bigint,
) {
  return {
    transaction: {},
    digest: '1111111111111111111111111111111111111111111',
    gasEstimate: 1200n,
    action,
    owner: mocks.firstOwner,
    managerId: mocks.firstManager,
    coinKey,
    amount,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  mocks.account = { address: mocks.firstOwner, chains: ['sui:testnet'] };
  mocks.network = 'testnet';
  mocks.client = {
    network: 'testnet',
    core: { getBalance: mocks.getBalance, waitForTransaction: mocks.wait },
  };
  mocks.sign
    .mockReset()
    .mockResolvedValue({ Transaction: { digest: '1111111111111111111111111111111111111111111' } });
  mocks.wait
    .mockReset()
    .mockResolvedValue({ Transaction: { digest: '1111111111111111111111111111111111111111111' } });
  mocks.getBalance.mockReset().mockImplementation(async ({ coinType }: { coinType: string }) => ({
    balance: {
      balance:
        coinType === MARKET.base.type
          ? '1250000000'
          : coinType === MARKET.quote.type
            ? '6000000'
            : '1000000',
    },
  }));
  mocks.findManagers.mockReset().mockResolvedValue([
    {
      id: mocks.firstManager,
      owner: mocks.firstOwner,
      network: 'testnet',
      packageOriginalId: '0x5',
    },
  ]);
  mocks.readPortfolio
    .mockReset()
    .mockImplementation(async (_client, owner: string, managerId: string) =>
      portfolio(owner, managerId),
    );
  mocks.prepareDeposit
    .mockReset()
    .mockImplementation(async (_client, owner, managerId, coinKey, amount) => ({
      ...prepared('deposit', coinKey, amount),
      owner,
      managerId,
    }));
  mocks.prepareWithdrawal
    .mockReset()
    .mockImplementation(async (_client, owner, managerId, coinKey, amount) => ({
      ...prepared('withdraw', coinKey, amount),
      owner,
      managerId,
    }));
  mocks.readOpenOrders.mockReset().mockResolvedValue([]);
  mocks.prepareCancelOrder.mockReset();
});

it('shows verified wallet, available, locked, and settled balances by allowlisted asset', async () => {
  render(<BalanceManagerPanel onConfirmed={vi.fn()} />);

  const suiCard = await screen.findByRole('heading', { name: 'SUI' });
  const card = suiCard.closest('article');
  expect(card).not.toBeNull();
  expect(within(card!).getByText('1,25')).toBeInTheDocument();
  expect(within(card!).getByText('2,5')).toBeInTheDocument();
  expect(within(card!).getByText('0,1')).toBeInTheDocument();
  expect(within(card!).getByText('0,05')).toBeInTheDocument();
  expect(mocks.findManagers).toHaveBeenCalledWith(mocks.client, mocks.firstOwner);
  expect(mocks.readPortfolio).toHaveBeenCalledWith(
    mocks.client,
    mocks.firstOwner,
    mocks.firstManager,
  );
});

it('reviews an exact deposit before signing and refreshes after confirmation', async () => {
  const onConfirmed = vi.fn();
  render(<BalanceManagerPanel onConfirmed={onConfirmed} />);
  await screen.findByRole('heading', { name: 'SUI' });

  fireEvent.change(screen.getByLabelText('Thao tác'), { target: { value: 'deposit' } });
  fireEvent.change(screen.getByLabelText('Tài sản'), { target: { value: 'DBUSDC' } });
  fireEvent.change(screen.getByLabelText('Số lượng (DBUSDC)'), { target: { value: '1,25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại giao dịch' }));

  expect(await screen.findByRole('heading', { name: 'Xem lại trước khi ký' })).toBeInTheDocument();
  expect(screen.getAllByText('Nạp vào tài khoản')).toHaveLength(2);
  expect(mocks.prepareDeposit).toHaveBeenCalledWith(
    mocks.client,
    mocks.firstOwner,
    mocks.firstManager,
    'DBUSDC',
    1_250_000n,
  );
  expect(mocks.sign).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ký trong ví' }));
  await waitFor(() => expect(mocks.sign).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(screen.getByText('Giao dịch đã được xác nhận on-chain')).toBeInTheDocument(),
  );
  expect(mocks.sign).toHaveBeenCalledWith(
    expect.objectContaining({ account: mocks.account, network: 'testnet' }),
  );
  expect(onConfirmed).toHaveBeenCalledOnce();
});

it('keeps the SUI gas reserve when the user selects the maximum deposit', async () => {
  render(<BalanceManagerPanel onConfirmed={vi.fn()} />);
  await screen.findByRole('heading', { name: 'SUI' });

  fireEvent.click(screen.getByRole('button', { name: 'Tối đa' }));
  expect(screen.getByLabelText('Số lượng (SUI)')).toHaveValue('1.15');
});

it('locks the withdrawal destination to the connected owner in the review', async () => {
  render(<BalanceManagerPanel onConfirmed={vi.fn()} />);
  await screen.findByRole('heading', { name: 'SUI' });

  fireEvent.change(screen.getByLabelText('Thao tác'), { target: { value: 'withdraw' } });
  fireEvent.change(screen.getByLabelText('Tài sản'), { target: { value: 'DBUSDC' } });
  fireEvent.change(screen.getByLabelText('Số lượng (DBUSDC)'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại giao dịch' }));

  await screen.findByRole('heading', { name: 'Xem lại trước khi ký' });
  expect(mocks.prepareWithdrawal).toHaveBeenCalledWith(
    mocks.client,
    mocks.firstOwner,
    mocks.firstManager,
    'DBUSDC',
    2_000_000n,
  );
  expect(screen.getByText(/Chủ sở hữu đã xác minh/)).toHaveTextContent(mocks.firstOwner);
});

it('shows the no-manager empty state without inventing account balances', async () => {
  mocks.findManagers.mockResolvedValueOnce([]);
  render(<BalanceManagerPanel onConfirmed={vi.fn()} />);

  expect(await screen.findByText('Ví chưa có BalanceManager đã đăng ký.')).toBeInTheDocument();
  expect(mocks.readPortfolio).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Xem lại giao dịch' })).not.toBeInTheDocument();
});

it('keeps a rejected signature distinct from a submitted transaction', async () => {
  mocks.sign.mockRejectedValueOnce({ code: 4001000 });
  render(<BalanceManagerPanel onConfirmed={vi.fn()} />);
  await screen.findByRole('heading', { name: 'SUI' });
  fireEvent.change(screen.getByLabelText('Số lượng (SUI)'), { target: { value: '0,5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại giao dịch' }));
  await screen.findByRole('heading', { name: 'Xem lại trước khi ký' });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ký trong ví' }));

  expect(await screen.findByText('Bạn đã từ chối ký; giao dịch chưa được gửi')).toBeInTheDocument();
  expect(mocks.wait).not.toHaveBeenCalled();
});

it('keeps an unknown submitted digest visible and blocks a duplicate operation', async () => {
  mocks.wait.mockRejectedValueOnce(new Error('RPC timeout'));
  render(<BalanceManagerPanel onConfirmed={vi.fn()} />);
  await screen.findByRole('heading', { name: 'SUI' });
  fireEvent.change(screen.getByLabelText('Số lượng (SUI)'), { target: { value: '0.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại giao dịch' }));
  await screen.findByRole('heading', { name: 'Xem lại trước khi ký' });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ký trong ví' }));

  expect(await screen.findByText(/Chưa xác định được kết quả/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Xem lại giao dịch' })).toBeDisabled();
  expect(
    screen.getByRole('link', { name: /1111111111111111111111111111111111111111111/ }),
  ).toHaveAttribute(
    'href',
    'https://suiscan.xyz/testnet/tx/1111111111111111111111111111111111111111111',
  );
});

it('switches the verified owner with the wallet and never keeps the previous account data', async () => {
  const view = render(<BalanceManagerPanel onConfirmed={vi.fn()} />);
  await screen.findByRole('heading', { name: 'SUI' });
  mocks.account = { address: mocks.secondOwner, chains: ['sui:testnet'] };
  mocks.findManagers.mockResolvedValueOnce([
    {
      id: `0x${'4'.repeat(64)}`,
      owner: mocks.secondOwner,
      network: 'testnet',
      packageOriginalId: '0x5',
    },
  ]);
  mocks.readPortfolio.mockImplementationOnce(async (_client, owner: string, managerId: string) =>
    portfolio(owner, managerId),
  );

  await act(async () => view.rerender(<BalanceManagerPanel onConfirmed={vi.fn()} />));
  expect(await screen.findByText(/Chủ sở hữu đã xác minh/)).toHaveTextContent(mocks.secondOwner);
  expect(screen.queryByText(/Chủ sở hữu đã xác minh/)).not.toHaveTextContent(mocks.firstOwner);
  expect(mocks.findManagers).toHaveBeenLastCalledWith(mocks.client, mocks.secondOwner);
});
