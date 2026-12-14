import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { SubaccountsPanel } from './subaccounts-panel';

const mocks = vi.hoisted(() => {
  const account = { address: `0x${'1'.repeat(64)}`, chains: ['sui:testnet'] };
  const createDigest = 'A'.repeat(44);
  const registerDigest = 'B'.repeat(44);
  const managerId = `0x${'2'.repeat(64)}`;
  const sign = vi.fn();
  const wait = vi.fn();
  const getTransaction = vi.fn();
  const client = { network: 'testnet', core: { waitForTransaction: wait, getTransaction } };
  const kit = {
    signAndExecuteTransaction: sign,
    stores: {
      $connection: { get: () => ({ account }) },
      $currentNetwork: { get: () => 'testnet' },
    },
  };
  return {
    account,
    createDigest,
    registerDigest,
    managerId,
    sign,
    wait,
    getTransaction,
    client,
    kit,
  };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => mocks.client,
  useCurrentNetwork: () => 'testnet',
  useDAppKit: () => mocks.kit,
}));
vi.mock('../lib/dapp-kit', () => ({ dAppKit: {} }));
vi.mock('../lib/balance-manager', () => ({
  prepareBalanceManagerDeposit: vi.fn(),
  prepareBalanceManagerWithdrawal: vi.fn(),
  readBalanceManagerPortfolio: vi.fn(async () => ({ managerId: mocks.managerId, available: {} })),
}));
vi.mock('../lib/subaccounts', () => ({
  prepareSubaccountCreation: vi.fn(async () => ({
    transaction: { getDigest: async () => mocks.createDigest },
    digest: mocks.createDigest,
  })),
  prepareSubaccountRegistration: vi.fn(async () => ({
    transaction: { getDigest: async () => mocks.registerDigest },
    digest: mocks.registerDigest,
  })),
  prepareSubaccountTransfer: vi.fn(),
  listSubaccounts: vi.fn(async () => []),
  resolveCreatedSubaccount: vi.fn(async () => mocks.managerId),
}));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.sign.mockImplementation(async () => ({
    Transaction: {
      digest: mocks.sign.mock.calls.length <= 1 ? mocks.createDigest : mocks.registerDigest,
    },
  }));
  mocks.wait.mockImplementation(async ({ digest }) => ({ Transaction: { digest } }));
  mocks.getTransaction.mockImplementation(async ({ digest }) => ({ Transaction: { digest } }));
});

it('requires separate create and registration signatures, with on-chain verification', async () => {
  render(<SubaccountsPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'Tạo BalanceManager đầu tiên' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Ký và gửi giao dịch tạo' }));

  await screen.findByRole('button', { name: 'Kiểm tra trạng thái đăng ký on-chain' });
  expect(mocks.sign).toHaveBeenCalledTimes(1);
  expect(
    screen.queryByRole('button', { name: 'Ký và gửi giao dịch đăng ký' }),
  ).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái đăng ký on-chain' }));
  await screen.findByText(/Chưa thấy BalanceManager trong danh sách đăng ký on-chain/);
  fireEvent.click(await screen.findByRole('button', { name: 'Ký và gửi giao dịch đăng ký' }));
  await screen.findByText(/Giao dịch đăng ký đã xác nhận .* Đang chờ danh sách on-chain cập nhật/);
  expect(mocks.sign).toHaveBeenCalledTimes(2);
  expect(
    screen.queryByRole('button', { name: 'Ký và gửi giao dịch đăng ký' }),
  ).not.toBeInTheDocument();
  expect(mocks.wait.mock.calls.map(([arg]) => arg.digest)).toEqual([
    mocks.createDigest,
    mocks.registerDigest,
  ]);
});

it('restores an uncertain registration digest and verifies chain state before offering another signature', async () => {
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:subaccounts:${mocks.account.address}:${mocks.createDigest}`,
    JSON.stringify({
      network: 'testnet',
      scope: 'subaccounts',
      owner: mocks.account.address,
      digest: mocks.createDigest,
      action: 'subaccounts:create',
      status: 'confirmed',
      updatedAt: 1,
      managerId: mocks.managerId,
      recovery: 'registration',
    }),
  );
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:subaccounts:${mocks.account.address}:${mocks.registerDigest}`,
    JSON.stringify({
      network: 'testnet',
      scope: 'subaccounts',
      owner: mocks.account.address,
      digest: mocks.registerDigest,
      action: 'subaccounts:register',
      status: 'unknown',
      updatedAt: 2,
      managerId: mocks.managerId,
    }),
  );

  render(<SubaccountsPanel />);
  await screen.findByText(/register · Chưa xác định kết quả/);
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
  await screen.findByText(/Giao dịch đã xác nhận .* Danh sách on-chain chưa cập nhật/);
  expect(mocks.sign).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Ký và gửi giao dịch đăng ký' }),
  ).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái đăng ký on-chain' }));
  await screen.findByText(/Chưa thấy BalanceManager trong danh sách đăng ký on-chain/);
  expect(screen.getByRole('button', { name: 'Ký và gửi giao dịch đăng ký' })).toBeEnabled();
  expect(mocks.getTransaction).toHaveBeenCalledWith({
    digest: mocks.registerDigest,
    include: { effects: true, objectTypes: true },
  });
});
