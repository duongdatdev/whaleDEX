import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { LimitOrders } from './limit-orders';
import type { TradingTransaction } from './use-trading-transaction';

const mocks = vi.hoisted(() => {
  const account = { address: `0x${'1'.repeat(64)}`, chains: ['sui:testnet'] };
  const connection = {
    get: () => ({ account }),
    subscribe: vi.fn((listener: (value: { account: typeof account | null }) => void) => {
      listener({ account });
      return () => {};
    }),
  };
  return {
    account,
    network: 'testnet' as string,
    kit: { stores: { $connection: connection } },
    ids: vi.fn(),
    read: vi.fn(),
    prepare: vi.fn(),
    limit: vi.fn(),
    orders: vi.fn(),
    cancel: vi.fn(),
  };
});
vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => client,
  useCurrentNetwork: () => mocks.network,
  useDAppKit: () => mocks.kit,
}));
vi.mock('../lib/deepbook-orders', async (original) => ({
  ...(await original<typeof import('../lib/deepbook-orders')>()),
  readManagerIds: mocks.ids,
  readTradingAccount: mocks.read,
  prepareAccountAction: mocks.prepare,
  prepareLimitOrder: mocks.limit,
  readOpenOrders: mocks.orders,
  prepareCancelOrder: mocks.cancel,
}));
const client = { network: 'testnet' };
const manager = `0x${'2'.repeat(64)}`;
let tracker: TradingTransaction;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.network = 'testnet';
  tracker = {
    busy: false,
    checking: false,
    unresolved: false,
    record: null,
    records: [],
    storageAvailable: true,
    fillReceipt: undefined,
    execute: vi.fn(),
    check: vi.fn(),
    continueAnyway: vi.fn(),
  };
  mocks.ids.mockResolvedValue([manager]);
  mocks.orders.mockResolvedValue({
    owner: mocks.account.address,
    manager,
    orders: [],
    updatedAt: Date.now(),
  });
  mocks.read.mockResolvedValue({
    manager,
    owner: mocks.account.address,
    wallet: [2000000000n, 10000000n, 1000000n],
    available: { SUI: 1000000000n, DBUSDC: 0n, DEEP: 0n },
    locked: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    settled: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    exists: false,
    updatedAt: Date.now(),
  });
  mocks.prepare.mockResolvedValue({
    transaction: {},
    digest: 'A'.repeat(44),
    owner: mocks.account.address,
    action: 'Nạp vào tài khoản',
    gasEstimate: 100n,
    expiresAt: Date.now() + 30000,
  });
  mocks.limit.mockResolvedValue({
    transaction: {},
    digest: 'A'.repeat(44),
    owner: mocks.account.address,
    action: 'Mua SUI · Limit',
    gasEstimate: 100n,
    expiresAt: Date.now() + 30000,
    intent: {
      manager,
      owner: mocks.account.address,
      price: 1000000n,
      quantity: 1000000000n,
      clientOrderId: '123',
      postOnly: false,
      expiration: Date.now() + 86400000,
    },
    rules: { tick: 1000n, lot: 100000000n, minimum: 1000000000n },
    quoteAmount: 1000000n,
    deepFee: 100n,
  });
});
function mount(marketId: 'SUI_DBUSDC' | 'DEEP_SUI' = 'SUI_DBUSDC') {
  return render(<LimitOrders tracker={tracker} now={Date.now()} version={0} marketId={marketId} />);
}
it('shows compact funding controls and a full accessible manager ID disclosure', async () => {
  mocks.read.mockResolvedValueOnce({
    manager,
    owner: mocks.account.address,
    wallet: [2000000000n, 10000000n, 1000000n],
    available: { SUI: 1000000000n, DBUSDC: 0n, DEEP: 0n },
    locked: { SUI: 100n, DBUSDC: 0n, DEEP: 0n },
    settled: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    exists: false,
    updatedAt: Date.now(),
  });
  render(<LimitOrders tracker={tracker} now={Date.now()} version={0} fundingOnly />);
  await screen.findByRole('region', { name: 'Số dư tài khoản' });
  expect(screen.getByText(/0x222222…222222/)).toBeInTheDocument();
  expect(screen.getByText('Số dư')).toBeInTheDocument();
  expect(
    screen.getByText('Có tài sản đang khóa. Hủy lệnh tương ứng trước khi rút.'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByText('Hiện đầy đủ Manager ID'));
  expect(screen.getByText(manager)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Rút về ví' }));
  expect(screen.getByRole('button', { name: 'Rút về ví' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByText('Cách đọc số dư'));
  expect(screen.getByText('Tiền trong Manager, có thể dùng cho lệnh.')).toBeInTheDocument();
});
it('reviews deposits before calling the wallet and invalidates review when inputs change', async () => {
  mount();
  await screen.findByRole('table');
  fireEvent.change(screen.getByLabelText('Số lượng nạp/rút'), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Xem lại nạp token'));
  await screen.findByLabelText('Xem lại thao tác tài khoản');
  expect(tracker.execute).not.toHaveBeenCalled();
  expect(mocks.prepare).toHaveBeenCalledWith(
    client,
    mocks.account.address,
    {
      kind: 'deposit',
      manager,
      coin: 'SUI',
      amount: '1',
    },
    'SUI_DBUSDC',
  );
  fireEvent.change(screen.getByLabelText('Số lượng nạp/rút'), { target: { value: '0.5' } });
  expect(screen.queryByText('Xác nhận thao tác & ký')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Xem lại nạp token'));
  fireEvent.click(await screen.findByText('Xác nhận thao tác & ký'));
  await waitFor(() => expect(tracker.execute).toHaveBeenCalledOnce());
});
it('offers manager creation after a successful empty registry read', async () => {
  mocks.ids.mockResolvedValue([]);
  mount();
  fireEvent.click(await screen.findByText('Xem lại tạo tài khoản'));
  await screen.findByText('Xác nhận thao tác & ký');
  expect(mocks.prepare).toHaveBeenCalledWith(
    client,
    mocks.account.address,
    { kind: 'create' },
    'SUI_DBUSDC',
  );
  expect(tracker.execute).not.toHaveBeenCalled();
});
it('discards an in-flight review after the wallet connection changes', async () => {
  let resolve!: (value: unknown) => void;
  mocks.prepare.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  mount();
  await screen.findByRole('table');
  fireEvent.change(screen.getByLabelText('Số lượng nạp/rút'), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Xem lại nạp token'));
  const listener = vi.mocked(mocks.kit.stores.$connection.subscribe).mock
    .calls[0]![0] as unknown as (value: unknown) => void;
  act(() => listener({ account: null }));
  await act(async () => resolve({ owner: mocks.account.address, expiresAt: Date.now() + 30000 }));
  expect(screen.queryByText('Xác nhận thao tác & ký')).not.toBeInTheDocument();
});
it('blocks new writes while a transaction is unresolved', async () => {
  tracker.unresolved = true;
  mount();
  await screen.findByRole('table');
  expect(screen.getByText('Xem lại nạp token')).toBeDisabled();
});

it('reviews exact limit details and submits only after confirmation', async () => {
  const view = mount();
  await screen.findByLabelText('Giá giới hạn (DBUSDC/SUI)');
  fireEvent.change(screen.getByLabelText('Giá giới hạn (DBUSDC/SUI)'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Số lượng lệnh (SUI)'), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Xem lại lệnh giới hạn'));
  const button = await screen.findByText('Xác nhận đặt lệnh & ký');
  expect(tracker.execute).not.toHaveBeenCalled();
  expect(mocks.limit).toHaveBeenCalledWith(
    client,
    mocks.account.address,
    manager,
    {
      side: 'buy',
      price: '1',
      quantity: '1',
      postOnly: false,
      hours: 24,
    },
    'SUI_DBUSDC',
  );
  view.rerender(<LimitOrders tracker={tracker} now={Date.now() + 31000} version={0} />);
  expect(button).toBeDisabled();
  view.rerender(<LimitOrders tracker={tracker} now={Date.now()} version={0} />);
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(tracker.execute).toHaveBeenCalledOnce());
});

it('preserves typed order inputs while wallet balances refresh', async () => {
  mount();
  const price = await screen.findByLabelText('Giá giới hạn (DBUSDC/SUI)');
  fireEvent.change(price, { target: { value: '1.25' } });
  fireEvent.change(screen.getByLabelText('Số lượng lệnh (SUI)'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Làm mới tài khoản'));
  await waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText('Giá giới hạn (DBUSDC/SUI)')).toHaveValue('1.25');
  expect(screen.getByLabelText('Số lượng lệnh (SUI)')).toHaveValue('2');
});

it('keeps signing closed after a post-only simulation rejection', async () => {
  mocks.limit.mockRejectedValue(new Error('Post-only không tạo lệnh chờ trong mô phỏng.'));
  mount();
  await screen.findByLabelText('Giá giới hạn (DBUSDC/SUI)');
  fireEvent.click(screen.getByRole('button', { name: 'Post-only' }));
  fireEvent.change(screen.getByLabelText('Giá giới hạn (DBUSDC/SUI)'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Số lượng lệnh (SUI)'), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Xem lại lệnh giới hạn'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Post-only không tạo lệnh');
  expect(screen.queryByText('Xác nhận đặt lệnh & ký')).not.toBeInTheDocument();
  expect(tracker.execute).not.toHaveBeenCalled();
});

it('shows partial fills and reviews cancellation before signing', async () => {
  const order = {
    id: '18446744073709551617',
    clientOrderId: '123',
    side: 'buy',
    price: 1000000n,
    quantity: 2000000000n,
    filled: 1000000000n,
    remaining: 1000000000n,
    expiration: Date.now() + 86400000,
  };
  mocks.orders.mockResolvedValue({
    owner: mocks.account.address,
    manager,
    orders: [order],
    updatedAt: Date.now(),
  });
  mocks.cancel.mockResolvedValue({
    ...(await mocks.prepare()),
    action: 'Hủy lệnh',
    manager,
    order,
  });
  mount();
  expect(await screen.findByText('Khớp một phần')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(`Xem lại hủy lệnh ${order.id}`));
  await screen.findByLabelText('Xem lại hủy lệnh');
  expect(mocks.cancel).toHaveBeenCalledWith(
    client,
    mocks.account.address,
    manager,
    order.id,
    'SUI_DBUSDC',
  );
  expect(tracker.execute).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Giữ lệnh mở'));
  expect(screen.queryByText('Xác nhận hủy lệnh & ký')).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(`Xem lại hủy lệnh ${order.id}`));
  fireEvent.click(await screen.findByText('Xác nhận hủy lệnh & ký'));
  await waitFor(() => expect(tracker.execute).toHaveBeenCalledOnce());
});

it('does not represent a failed order read as an empty account', async () => {
  mocks.orders.mockRejectedValue(new Error('RPC outage'));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Không đọc được lệnh mở');
  expect(screen.queryByText(/Chưa có lệnh mở cho tài khoản/)).not.toBeInTheDocument();
});

it('tells a connected wallet on another network to switch before trading', () => {
  mocks.network = 'mainnet';
  render(<LimitOrders tracker={tracker} now={Date.now()} version={0} spot marketId="SUI_DBUSDC" />);
  expect(screen.getAllByText(/Ví đã kết nối nhưng không ở Sui Testnet/).length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Chuyển ví sang Sui Testnet' })).toBeDisabled();
});

it('keeps the spot form honest while the trading account is still loading', async () => {
  render(<LimitOrders tracker={tracker} now={Date.now()} version={0} spot marketId="SUI_DBUSDC" />);
  expect(screen.getByRole('button', { name: 'Cần tài khoản giao dịch' })).toBeDisabled();
  await screen.findByLabelText('Giá giới hạn (DBUSDC/SUI)');
  fireEvent.change(screen.getByLabelText('Giá giới hạn (DBUSDC/SUI)'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Số lượng lệnh (SUI)'), { target: { value: '1' } });
  expect(screen.getByRole('button', { name: 'Xem lại lệnh giới hạn' })).toBeEnabled();
});

it('sizes spot allocation in whole lots and hides it for market orders', async () => {
  render(<LimitOrders tracker={tracker} now={Date.now()} version={0} spot lotSize={0.1} />);
  await screen.findByRole('button', { name: 'Xem lại lệnh giới hạn' });
  fireEvent.click(screen.getByRole('button', { name: 'Bán SUI' }));
  const slider = screen.getByRole('slider');
  fireEvent.change(slider, { target: { value: '5' } });
  expect(screen.getByLabelText('Số lượng lệnh (SUI)')).toHaveValue('0.5');
  expect(slider).toHaveAttribute('aria-valuetext', '50%');
  fireEvent.click(screen.getByRole('button', { name: 'Market' }));
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
});
