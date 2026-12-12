import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { StakingPanel } from './staking-panel';

const mocks = vi.hoisted(() => {
  const account = { address: `0x${'1'.repeat(64)}`, chains: ['sui:testnet'] };
  const digest = 'A'.repeat(44);
  const wait = vi.fn();
  const getTransaction = vi.fn();
  const sign = vi.fn();
  const client = {
    network: 'testnet',
    getBalance: vi.fn(async () => ({ balance: { balance: '10000000000' } })),
    core: { waitForTransaction: wait, getTransaction },
  };
  const kit = {
    signAndExecuteTransaction: sign,
    stores: {
      $connection: { get: () => ({ account }) },
      $currentNetwork: { get: () => 'testnet' },
    },
  };
  return { account, digest, wait, getTransaction, sign, client, kit };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => mocks.client,
  useCurrentNetwork: () => 'testnet',
  useDAppKit: () => mocks.kit,
}));
vi.mock('../lib/dapp-kit', () => ({ dAppKit: {} }));
vi.mock('../lib/staking', () => ({
  prepareSuiStake: vi.fn(async () => ({
    transaction: { getDigest: async () => mocks.digest },
    gasEstimate: 1000n,
    action: 'stake',
    owner: mocks.account.address,
    amount: 2_000_000_000n,
    validatorAddress: `0x${'2'.repeat(64)}`,
  })),
  prepareSuiStakeWithdrawal: vi.fn(),
  readSuiStakePositions: vi.fn(async () => ({ positions: [] })),
  readSuiValidators: vi.fn(async () => [
    {
      address: `0x${'2'.repeat(64)}`,
      name: 'Validator A',
      description: '',
      votingPower: 1n,
      stake: 1n,
      commissionBps: 100n,
      poolId: `0x${'3'.repeat(64)}`,
    },
  ]),
}));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.client.network = 'testnet';
  mocks.sign.mockResolvedValue({ Transaction: { digest: mocks.digest } });
  mocks.wait.mockResolvedValue({ Transaction: { digest: mocks.digest } });
  mocks.getTransaction.mockResolvedValue({
    Transaction: { digest: mocks.digest, effects: { status: { success: true } } },
  });
});

it('restores an unknown stake digest, checks it without signing, and unlocks after confirmation', async () => {
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:staking:${mocks.account.address}:${mocks.digest}`,
    JSON.stringify({
      network: 'testnet',
      scope: 'staking',
      owner: mocks.account.address,
      digest: mocks.digest,
      action: 'staking:stake',
      status: 'unknown',
      updatedAt: 1,
    }),
  );
  render(<StakingPanel />);
  await screen.findByText(/stake · unknown/);
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
  await screen.findByText(`Đã xác nhận giao dịch staking · ${mocks.digest}`);

  expect(mocks.getTransaction).toHaveBeenCalledWith({
    digest: mocks.digest,
    include: { effects: true },
  });
  expect(mocks.sign).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Số lượng SUI'), { target: { value: '2' } });
  expect(screen.getByRole('button', { name: 'Xem lại ủy quyền' })).toBeEnabled();
});

it('stores the actual digest and status before finishing a stake operation', async () => {
  render(<StakingPanel />);
  const input = await screen.findByLabelText('Số lượng SUI');
  fireEvent.change(input, { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại ủy quyền' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Ký và gửi yêu cầu' }));
  await screen.findByText(/Đã gửi yêu cầu ủy quyền/);
  await waitFor(() => {
    const stored = Object.keys(localStorage).find((key) => key.includes(mocks.digest));
    expect(stored).toBeDefined();
    expect(JSON.parse(localStorage.getItem(stored!)!).status).toBe('confirmed');
  });
});
