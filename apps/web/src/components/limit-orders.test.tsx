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
    kit: { stores: { $connection: connection } },
    ids: vi.fn(),
    read: vi.fn(),
    prepare: vi.fn(),
  };
});
vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => client,
  useDAppKit: () => mocks.kit,
}));
vi.mock('../lib/deepbook-orders', async (original) => ({
  ...(await original<typeof import('../lib/deepbook-orders')>()),
  readManagerIds: mocks.ids,
  readTradingAccount: mocks.read,
  prepareAccountAction: mocks.prepare,
}));
const client = { network: 'testnet' };
const manager = `0x${'2'.repeat(64)}`;
let tracker: TradingTransaction;
beforeEach(() => {
  vi.clearAllMocks();
  tracker = {
    busy: false,
    checking: false,
    unresolved: false,
    record: null,
    execute: vi.fn(),
    check: vi.fn(),
    forget: vi.fn(),
  };
  mocks.ids.mockResolvedValue([manager]);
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
});
function mount() {
  return render(<LimitOrders tracker={tracker} now={Date.now()} version={0} />);
}
it('reviews deposits before calling the wallet and invalidates review when inputs change', async () => {
  mount();
  await screen.findByRole('table');
  fireEvent.change(screen.getByLabelText('Số lượng nạp/rút'), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Xem lại nạp token'));
  await screen.findByLabelText('Xem lại thao tác tài khoản');
  expect(tracker.execute).not.toHaveBeenCalled();
  expect(mocks.prepare).toHaveBeenCalledWith(client, mocks.account.address, {
    kind: 'deposit',
    manager,
    coin: 'SUI',
    amount: '1',
  });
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
  expect(mocks.prepare).toHaveBeenCalledWith(client, mocks.account.address, { kind: 'create' });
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
