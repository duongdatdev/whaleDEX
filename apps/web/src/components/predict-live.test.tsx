import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const plan = {
    accepting: true,
    refusal: null,
    totalDebit: 5.1,
    expectedDebit: 4.9,
    budget: 4.5,
    potentialPayout: 10,
    minPayout: 8,
    orderFee: 0.6,
    slippage: { cents: 5 },
  };
  const board = {
    id: '0xmarket123456',
    expiryMs: 1_800_000_000_000n,
    tickSize: 0.01,
    admissionTickSize: 1,
    referencePrice: 50_000,
    nav: 100,
    up: 0.6,
    down: 0.4,
    mintPaused: false,
  };
  const predictClient = {
    cfg: { quoteCoinType: '0xcoin::usdc::USDC' },
    read: {
      balance: vi.fn(),
      positions: vi.fn(),
      planMint: vi.fn(),
      order: vi.fn(),
      settlement: vi.fn(),
    },
    tx: {
      deposit: vi.fn(() => ({ kind: 'deposit-transaction' })),
      withdraw: vi.fn(async () => ({ kind: 'withdraw-transaction' })),
      enqueuePlan: vi.fn(async () => ({ transaction: { kind: 'queued-transaction' } })),
    },
    decode: { enqueue: vi.fn(() => ({ recordId: 71n })) },
  };
  const suiClient = {
    core: {
      getBalance: vi.fn(),
      getTransaction: vi.fn(async () => ({ Transaction: { events: [] } })),
    },
  };
  const dAppKit = {
    signAndExecuteTransaction: vi.fn(async () => ({ Transaction: { digest: '0xabcdef123456' } })),
  };
  return {
    account: null as null | { address: string; chains: string[] },
    predictClient,
    board,
    plan,
    suiClient,
    dAppKit,
  };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => mocks.suiClient,
  useCurrentNetwork: () => 'testnet',
}));
vi.mock('../lib/dapp-kit', () => ({ dAppKit: mocks.dAppKit }));
vi.mock('../lib/predict-live', () => ({
  createPredictClient: () => mocks.predictClient,
  loadPredictBoards: () => Promise.resolve([mocks.board]),
  parsePredictAmount: (value: string) => {
    if (!/^\d+(?:[.,]\d{1,6})?$/.test(value)) return null;
    const amount = Number(value.replace(',', '.'));
    return amount > 0 && Number.isFinite(amount) ? amount : null;
  },
}));

import { PredictLive } from './predict-live';

beforeEach(() => {
  window.localStorage.clear();
  mocks.account = { address: '0xwallet', chains: ['sui:testnet'] };
  mocks.predictClient.read.balance.mockReset().mockResolvedValue(20);
  mocks.predictClient.read.positions.mockReset().mockResolvedValue([]);
  mocks.predictClient.read.planMint.mockReset().mockResolvedValue(mocks.plan);
  mocks.predictClient.read.order.mockReset().mockResolvedValue({ view: { state: 'filled' } });
  mocks.predictClient.read.settlement.mockReset().mockResolvedValue({ settled: false });
  mocks.predictClient.tx.deposit.mockClear();
  mocks.predictClient.tx.withdraw.mockClear();
  mocks.predictClient.tx.enqueuePlan.mockClear();
  mocks.suiClient.core.getBalance
    .mockReset()
    .mockResolvedValue({ balance: { balance: '10000000' } });
  mocks.suiClient.core.getTransaction
    .mockReset()
    .mockResolvedValue({ Transaction: { events: [] } });
  mocks.dAppKit.signAndExecuteTransaction.mockReset().mockResolvedValue({
    Transaction: { digest: '0xabcdef123456' },
  });
});

afterEach(() => cleanup());

describe('PredictLive', () => {
  it('reviews and submits a live queued order through the connected wallet', async () => {
    render(<PredictLive description="Live Testnet data" />);

    await screen.findByRole('heading', { name: 'Phiếu dự đoán' });
    fireEvent.change(screen.getByLabelText('Ngân sách tối đa'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại lệnh' }));
    await screen.findByRole('heading', { name: 'Xem lại lệnh Có' });
    expect(screen.getByText('5,10 DUSDC')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Lệnh được đưa vào hàng chờ, định giá theo Pyth sau khi gửi. Lệnh có thể được khớp hoặc hoàn tiền; đây chưa phải xác nhận khớp.',
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ký lệnh' }));
    expect(await screen.findByText(/Lệnh đã được Sui xác nhận và xếp hàng/)).toBeInTheDocument();
    expect(mocks.predictClient.read.planMint).toHaveBeenCalledWith(
      '0xwallet',
      expect.objectContaining({ underlying: 'BTC', side: 'up', strike: 50000 }),
      { amount: 5, slippageCents: 5 },
    );
    expect(mocks.predictClient.tx.enqueuePlan).toHaveBeenCalledOnce();
    expect(mocks.predictClient.decode.enqueue).toHaveBeenCalledOnce();
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ network: 'testnet', transaction: { kind: 'queued-transaction' } }),
    );
  });

  it('creates an account and deposits wallet DUSDC in one signed transaction', async () => {
    mocks.predictClient.read.balance.mockRejectedValue(
      Object.assign(new Error('not found'), { code: 'NOT_FOUND' }),
    );
    render(<PredictLive />);

    await screen.findByText(/Chưa tạo tài khoản/);
    fireEvent.change(screen.getByLabelText('Nạp DUSDC và tạo tài khoản'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản và nạp' }));

    expect(
      await screen.findByText(/Giao dịch tạo tài khoản Predict và nạp số dư đã được Sui xác nhận/),
    ).toBeInTheDocument();
    expect(mocks.predictClient.tx.deposit).toHaveBeenCalledWith('0xwallet', 3, { create: true });
  });

  it('withdraws Predict DUSDC to the wallet with a signed Testnet transaction', async () => {
    render(<PredictLive />);
    await screen.findByRole('heading', { name: 'Phiếu dự đoán' });
    fireEvent.change(screen.getByLabelText('Rút DUSDC về ví'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rút DUSDC' }));
    expect(await screen.findByText(/đã xác nhận lệnh rút DUSDC/)).toBeInTheDocument();
    expect(mocks.predictClient.tx.withdraw).toHaveBeenCalledWith('0xwallet', 4);
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        network: 'testnet',
        transaction: { kind: 'withdraw-transaction' },
      }),
    );
  });

  it('recovers saved queue records through on-chain order and settlement reads', async () => {
    window.localStorage.setItem(
      'whaledex.predict.queue.v1:0xwallet',
      JSON.stringify([
        {
          marketId: mocks.board.id,
          expiryMs: String(mocks.board.expiryMs),
          side: 'up',
          strike: 50000,
          recordId: '71',
        },
      ]),
    );
    mocks.predictClient.read.order.mockResolvedValue(null);
    mocks.predictClient.read.settlement.mockResolvedValue({ settled: true, settlementPrice: null });
    render(<PredictLive />);
    expect(await screen.findByText('settled · price unavailable')).toBeInTheDocument();
    expect(mocks.predictClient.read.order).toHaveBeenCalledWith(
      expect.objectContaining({ marketId: mocks.board.id, strike: 50000 }),
      71n,
    );
    expect(mocks.predictClient.read.settlement).toHaveBeenCalledOnce();
  });
});
