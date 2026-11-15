import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { OpenOrdersPanel } from './open-orders-panel';

const mocks = vi.hoisted(() => {
  const owner = `0x${'1'.repeat(64)}`;
  const managerId = `0x${'2'.repeat(64)}`;
  const sign = vi.fn();
  const wait = vi.fn();
  const readOpenOrders = vi.fn();
  const prepareCancelOrder = vi.fn();
  return {
    owner,
    managerId,
    account: { address: owner, chains: ['sui:testnet'] } as {
      address: string;
      chains: string[];
    } | null,
    network: 'testnet',
    client: { network: 'testnet', core: { waitForTransaction: wait } },
    sign,
    wait,
    readOpenOrders,
    prepareCancelOrder,
  };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentNetwork: () => mocks.network,
  useDAppKit: () => ({
    signAndExecuteTransaction: mocks.sign,
    stores: {
      $connection: { get: () => ({ account: mocks.account }) },
      $currentNetwork: { get: () => mocks.network },
    },
  }),
}));

vi.mock('../lib/open-orders', () => ({
  readOpenOrders: mocks.readOpenOrders,
  prepareCancelOrder: mocks.prepareCancelOrder,
}));

const order = {
  orderId: '123456789',
  clientOrderId: 1_729_000_000_001n,
  managerId: mocks.managerId,
  side: 'buy' as const,
  price: 2_500_000n,
  quantity: 1_000_000_000n,
  filledQuantity: 250_000_000n,
  remainingQuantity: 750_000_000n,
  feeIsDeep: true,
  statusCode: 0,
  expiration: 1_800_000_000_000n,
  status: 'partially-filled' as const,
};
const digest = '1111111111111111111111111111111111111111111';
const prepared = {
  transaction: {},
  digest,
  gasEstimate: 1_200n,
  owner: mocks.owner,
  managerId: mocks.managerId,
  orderId: order.orderId,
  order,
};

function renderPanel(onConfirmed = vi.fn()) {
  return {
    onConfirmed,
    ...render(
      <OpenOrdersPanel
        client={mocks.client as never}
        owner={mocks.owner}
        managerId={mocks.managerId}
        balanceRefreshVersion={0}
        onConfirmed={onConfirmed}
      />,
    ),
  };
}

beforeEach(() => {
  window.localStorage.clear();
  mocks.account = { address: mocks.owner, chains: ['sui:testnet'] };
  mocks.network = 'testnet';
  mocks.readOpenOrders.mockReset().mockResolvedValue([order]);
  mocks.prepareCancelOrder.mockReset().mockResolvedValue(prepared);
  mocks.sign.mockReset().mockResolvedValue({
    Transaction: { digest },
  });
  mocks.wait.mockReset().mockResolvedValue({ Transaction: { digest } });
});

it('shows exact partial-fill amounts and the freshness of the on-chain snapshot', async () => {
  renderPanel();

  expect(await screen.findByText('Khớp một phần')).toBeInTheDocument();
  expect(screen.getByText('0,75 SUI')).toBeInTheDocument();
  expect(screen.getByText(/Cập nhật \d+ giây trước/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Xem lại hủy lệnh' })).toBeEnabled();
});

it('shows a cancel review before wallet signing and refreshes after confirmation', async () => {
  mocks.readOpenOrders.mockResolvedValueOnce([order]).mockResolvedValue([]);
  const { onConfirmed } = renderPanel();
  await screen.findByText('Khớp một phần');

  fireEvent.click(screen.getByRole('button', { name: 'Xem lại hủy lệnh' }));
  expect(await screen.findByRole('heading', { name: 'Xem lại thao tác hủy' })).toBeInTheDocument();
  expect(mocks.prepareCancelOrder).toHaveBeenCalledWith(
    mocks.client,
    mocks.owner,
    mocks.managerId,
    order.orderId,
  );
  expect(mocks.sign).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Ký hủy trong ví' }));
  await waitFor(() => expect(mocks.sign).toHaveBeenCalledOnce());
  expect(await screen.findByText(/Giao dịch hủy đã xác nhận/)).toBeInTheDocument();
  expect(onConfirmed).toHaveBeenCalledOnce();
  expect(mocks.readOpenOrders).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('link', { name: new RegExp(digest) })).toHaveAttribute(
    'href',
    `https://suiscan.xyz/testnet/tx/${digest}`,
  );
});

it('keeps an unknown submitted digest visible and blocks duplicate cancel signing', async () => {
  mocks.wait
    .mockRejectedValueOnce(new Error('RPC timeout'))
    .mockResolvedValueOnce({ Transaction: { digest } });
  renderPanel();
  await screen.findByText('Khớp một phần');
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại hủy lệnh' }));
  await screen.findByRole('heading', { name: 'Xem lại thao tác hủy' });
  fireEvent.click(screen.getByRole('button', { name: 'Ký hủy trong ví' }));

  expect(await screen.findByText(/Chưa xác định được kết quả/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Kiểm tra digest' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Xem lại hủy lệnh' })).toBeDisabled();
  expect(mocks.sign).toHaveBeenCalledOnce();

  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra digest' }));
  expect(await screen.findByText(/Giao dịch hủy đã xác nhận/)).toBeInTheDocument();
  expect(mocks.sign).toHaveBeenCalledOnce();
});

it('surfaces a read error with a reload action instead of showing a false empty state', async () => {
  mocks.readOpenOrders
    .mockRejectedValueOnce(new Error('RPC unavailable'))
    .mockResolvedValueOnce([order]);
  renderPanel();

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể đọc open orders');
  expect(screen.queryByText('Không có lệnh mở trong BalanceManager này.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại' }));
  expect(await screen.findByText('Khớp một phần')).toBeInTheDocument();
  expect(mocks.readOpenOrders).toHaveBeenCalledTimes(2);
});

it('does not sign a review after the connected account changes', async () => {
  const view = renderPanel();
  await screen.findByText('Khớp một phần');
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại hủy lệnh' }));
  await screen.findByRole('heading', { name: 'Xem lại thao tác hủy' });

  mocks.account = { address: `0x${'3'.repeat(64)}`, chains: ['sui:testnet'] };
  view.rerender(
    <OpenOrdersPanel
      client={mocks.client as never}
      owner={mocks.owner}
      managerId={mocks.managerId}
      balanceRefreshVersion={0}
      onConfirmed={vi.fn()}
    />,
  );

  expect(screen.getByRole('button', { name: 'Ký hủy trong ví' })).toBeDisabled();
  expect(mocks.sign).not.toHaveBeenCalled();
});
