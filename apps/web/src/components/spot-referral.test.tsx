import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { SpotReferral } from './spot-referral';

const mocks = vi.hoisted(() => {
  const account = { address: `0x${'1'.repeat(64)}`, chains: ['sui:testnet'] };
  const digest = 'A'.repeat(44);
  const getTransaction = vi.fn();
  const client = { network: 'testnet', core: { getTransaction } };
  const kit = {
    stores: {
      $connection: { get: () => ({ account }) },
      $currentNetwork: { get: () => 'testnet' },
    },
  };
  return { account, digest, getTransaction, client, kit };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => mocks.client,
  useCurrentNetwork: () => 'testnet',
  useDAppKit: () => mocks.kit,
}));
vi.mock('../lib/dapp-kit', () => ({ dAppKit: {} }));
vi.mock('../lib/balance-manager', () => ({ findOwnedBalanceManagers: vi.fn(async () => []) }));
vi.mock('../lib/spot-referral', () => ({
  extractCreatedSpotReferralId: vi.fn(),
  prepareClaimSpotReferralFees: vi.fn(),
  prepareCreateSpotReferral: vi.fn(),
  prepareSetBalanceManagerSpotReferral: vi.fn(),
  readSpotReferralBalances: vi.fn(),
  verifySpotPoolReferral: vi.fn(),
}));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.getTransaction.mockResolvedValue({
    Transaction: { digest: mocks.digest, effects: { status: { success: true } } },
  });
});

it('restores referral history and checks its digest without resubmitting', async () => {
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:referral:${mocks.account.address}:${mocks.digest}`,
    JSON.stringify({
      network: 'testnet',
      scope: 'referral',
      owner: mocks.account.address,
      digest: mocks.digest,
      action: 'referral:create-referral',
      status: 'unknown',
      updatedAt: 1,
    }),
  );

  render(<SpotReferral />);
  await screen.findByText(/create-referral · Chưa xác định kết quả/);
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
  await screen.findByRole('button', { name: 'Khôi phục referral ID' });
  await screen.findByText(/create-referral · Đã xác nhận on-chain/);

  expect(mocks.getTransaction).toHaveBeenCalledWith({
    digest: mocks.digest,
    include: { effects: true },
  });
});
