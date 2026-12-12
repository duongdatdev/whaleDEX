import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const transaction = (kind: string) => ({ kind, setSender: vi.fn() });
  const plan = {
    accepting: true,
    refusal: null,
    totalDebit: 5.1,
    expectedDebit: 4.9,
    budget: 4.5,
    potentialPayout: 10,
    minPayout: 8,
    orderFee: 0.6,
    pricePerContract: 0.49,
    slippage: { cents: 5 },
  };
  const board = {
    id: '0xmarket123456',
    expiryMs: 1_800_000_000_000n,
    tickSize: 0.01,
    admissionTickSize: 1,
    referencePrice: 50_000,
    strike: 50_000,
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
      planSell: vi.fn(),
      order: vi.fn(),
      settlement: vi.fn(),
    },
    tx: {
      deposit: vi.fn(() => transaction('deposit-transaction')),
      withdraw: vi.fn(async () => transaction('withdraw-transaction')),
      enqueuePlan: vi.fn(async () => ({ transaction: { kind: 'queued-transaction' } })),
    },
    decode: { enqueue: vi.fn(() => ({ recordId: 72n })) },
  };
  const suiClient = {
    core: {
      getBalance: vi.fn(),
      getTransaction: vi.fn(async () => ({
        Transaction: { events: [], effects: { status: { success: true } } },
      })),
      simulateTransaction: vi.fn(async () => ({
        Transaction: {
          effects: {
            status: { success: true },
            gasUsed: { computationCost: '1000', storageCost: '0', storageRebate: '0' },
          },
        },
        gasPaymentMocked: false,
      })),
      waitForTransaction: vi.fn(async () => ({ Transaction: { digest: '0xabcdef123456' } })),
    },
  };
  const dAppKit = {
    signAndExecuteTransaction: vi.fn(async () => ({ Transaction: { digest: '0xabcdef123456' } })),
    stores: {
      $connection: { get: () => ({ account: mocks.account }) },
      $currentNetwork: { get: () => mocks.network },
    },
  };
  return {
    account: null as null | { address: string; chains: string[] },
    network: 'testnet' as 'testnet' | 'mainnet',
    predictClient,
    board,
    boards: [board],
    detailLoader: vi.fn(),
    plan,
    suiClient,
    dAppKit,
  };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentClient: () => mocks.suiClient,
  useCurrentNetwork: () => mocks.network,
}));
vi.mock('../lib/dapp-kit', () => ({ dAppKit: mocks.dAppKit }));
vi.mock('../lib/predict-live', () => ({
  createPredictClient: () => mocks.predictClient,
  loadPredictMarketDetail: (...args: unknown[]) => mocks.detailLoader(...args),
  loadPredictBoards: () => Promise.resolve(mocks.boards),
  MIN_MARKET_LIFETIME_MS: 30_000,
  parsePredictAmount: (value: string) => {
    if (!/^\d+(?:[.,]\d{1,6})?$/.test(value)) return null;
    const amount = Number(value.replace(',', '.'));
    return amount > 0 && Number.isFinite(amount) ? amount : null;
  },
}));

import { PredictLive } from './predict-live';

beforeAll(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});

afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

beforeEach(() => {
  window.localStorage.clear();
  mocks.account = { address: '0xwallet', chains: ['sui:testnet'] };
  mocks.network = 'testnet';
  mocks.boards = [mocks.board];
  mocks.detailLoader
    .mockReset()
    .mockImplementation(
      async (
        _client: unknown,
        detail: { id: string; underlying: 'BTC' | 'ETH'; expiryMs: bigint; strike: number },
      ) => ({
        ...mocks.board,
        id: detail.id,
        underlying: detail.underlying,
        expiryMs: detail.expiryMs,
        strike: detail.strike,
        referencePrice: 52_500,
        up: 0.61,
        down: 0.39,
        accepting: true,
      }),
    );
  mocks.predictClient.read.balance.mockReset().mockResolvedValue(20);
  mocks.predictClient.read.positions.mockReset().mockResolvedValue([]);
  mocks.predictClient.read.planMint.mockReset().mockResolvedValue(mocks.plan);
  mocks.predictClient.read.planSell.mockReset().mockResolvedValue({
    accepting: true,
    refusal: null,
    quote: { probability: 0.6, net: 5.4, quantityClosed: 3 },
    proceeds: 6,
    net: 5.4,
    minProceeds: 5.7,
    minNet: 5.1,
    orderFee: 0.6,
    slippage: { cents: 5 },
    timing: { tauMs: 1_800_000_000_000n },
    raw: { minProceeds: 5_700_000n, minProbability: 550_000_000n, orderFee: 600_000n },
  });
  mocks.predictClient.read.order.mockReset().mockResolvedValue({ view: { state: 'filled' } });
  mocks.predictClient.read.settlement.mockReset().mockResolvedValue({ settled: false });
  mocks.predictClient.tx.deposit.mockClear();
  mocks.predictClient.tx.withdraw.mockClear();
  mocks.predictClient.tx.enqueuePlan.mockClear();
  mocks.suiClient.core.getBalance
    .mockReset()
    .mockImplementation(async ({ coinType }: { coinType: string }) => ({
      balance: { balance: coinType === '0x2::sui::SUI' ? '1000000000' : '10000000' },
    }));
  mocks.suiClient.core.getTransaction
    .mockReset()
    .mockResolvedValue({ Transaction: { events: [], effects: { status: { success: true } } } });
  mocks.suiClient.core.simulateTransaction.mockReset().mockResolvedValue({
    Transaction: {
      effects: {
        status: { success: true },
        gasUsed: { computationCost: '1000', storageCost: '0', storageRebate: '0' },
      },
    },
    gasPaymentMocked: false,
  });
  mocks.suiClient.core.waitForTransaction
    .mockReset()
    .mockResolvedValue({ Transaction: { digest: '0xabcdef123456' } });
  mocks.dAppKit.signAndExecuteTransaction.mockReset().mockResolvedValue({
    Transaction: { digest: '0xabcdef123456' },
  });
});

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

async function openTicket() {
  const featured = await screen.findByRole('region', { name: 'Thị trường nổi bật' });
  fireEvent.click(within(featured).getByRole('button', { name: /Có · trên mốc/ }));
  return screen.findByRole('dialog', { name: 'Phiếu dự đoán' });
}

async function openFunding() {
  await openTicket();
  const funding = screen.getByText('Nạp hoặc rút DUSDC');
  if (!funding.closest('details')?.open) fireEvent.click(funding);
}

describe('PredictLive', () => {
  it('renders the account queue as a dedicated portfolio with a catalog return link', async () => {
    render(<PredictLive view="portfolio" />);

    expect(await screen.findByRole('heading', { name: 'Kết quả của tôi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quay lại thị trường Crypto' })).toHaveAttribute(
      'href',
      '/outcomes?view=crypto',
    );
    expect(screen.getByRole('heading', { name: 'Vị thế và lệnh của ví' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đang mở' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chờ quyết toán' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đã quyết toán' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem thị trường' })).toHaveAttribute(
      'href',
      '/outcomes',
    );
    expect(screen.queryByRole('heading', { name: 'Thị trường kết quả' })).not.toBeInTheDocument();
  });

  it('reviews and submits a live queued order through the connected wallet', async () => {
    render(<PredictLive description="Live Testnet data" />);

    expect(await screen.findByRole('link', { name: 'Xem thị trường' })).toHaveAttribute(
      'href',
      '#predict-markets',
    );
    await openTicket();
    fireEvent.change(screen.getByLabelText('Số lượng hợp đồng'), { target: { value: '10' } });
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
      { quantity: 10, slippageCents: 5 },
    );
    expect(mocks.predictClient.tx.enqueuePlan).toHaveBeenCalledOnce();
    expect(mocks.predictClient.decode.enqueue).toHaveBeenCalledOnce();
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ network: 'testnet', transaction: { kind: 'queued-transaction' } }),
    );
  });

  it('recovers a buy receipt from its saved digest without signing again', async () => {
    mocks.suiClient.core.getTransaction.mockResolvedValueOnce({} as never);
    render(<PredictLive />);
    await openTicket();
    fireEvent.change(screen.getByLabelText('Số lượng hợp đồng'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại lệnh' }));
    await screen.findByRole('heading', { name: 'Xem lại lệnh Có' });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ký lệnh' }));
    expect(
      await screen.findByRole('heading', { name: 'Giao dịch Predict chưa rõ trạng thái' }),
    ).toBeInTheDocument();
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra và khôi phục receipt' }));
    await waitFor(() => expect(mocks.predictClient.decode.enqueue).toHaveBeenCalledOnce());
    expect(
      JSON.parse(window.localStorage.getItem('whaledex.predict.queue.v1:0xwallet') ?? '[]'),
    ).toEqual([expect.objectContaining({ recordId: '72', kind: 'mint' })]);
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledOnce();
  });

  it('filters questions and quotes the selected fixed strike for a No budget order', async () => {
    const other = { ...mocks.board, id: '0xother', referencePrice: 51_249.97, strike: 51_250 };
    mocks.boards = [mocks.board, other];
    render(<PredictLive />);
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Tìm thị trường' }), {
      target: { value: '51250' },
    });
    expect(screen.getByRole('link', { name: /BTC trên.*51\.250/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /BTC trên.*50\.000/i })).not.toBeInTheDocument();
    await openTicket();
    fireEvent.click(screen.getByRole('button', { name: 'Không $0.40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ngân sách' }));
    fireEvent.change(screen.getByLabelText('Ngân sách tối đa'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại lệnh' }));
    await screen.findByRole('heading', { name: 'Xem lại lệnh Không' });
    expect(mocks.predictClient.read.planMint).toHaveBeenCalledWith(
      '0xwallet',
      expect.objectContaining({ marketId: other.id, strike: 51250, side: 'down' }),
      { amount: 5, slippageCents: 5 },
    );
  });

  it('opens an ETH quick ticket with the selected side and passes that asset to the quote', async () => {
    const ethBoard = {
      ...mocks.board,
      id: '0xeth',
      underlying: 'ETH',
      strike: 1500,
      referencePrice: 1500,
    };
    mocks.boards = [mocks.board, ethBoard];
    render(<PredictLive />);
    fireEvent.click(await screen.findByRole('button', { name: /^ETH/ }));
    const featured = screen.getByRole('region', { name: 'Thị trường nổi bật' });
    await within(featured).findByRole('link', { name: /^Chi tiết: ETH/ });
    fireEvent.click(within(featured).getByRole('button', { name: /^Không/ }));

    const ticket = await screen.findByRole('dialog', { name: 'Phiếu dự đoán' });
    expect(within(ticket).getByRole('option', { name: '$0.05/hợp đồng' })).toHaveValue('5');
    expect(within(ticket).getByRole('presentation')).toHaveAttribute('src', '/coins/eth.svg');
    expect(within(ticket).getByRole('group', { name: 'Hành động giao dịch' })).toBeVisible();
    expect(within(ticket).getByRole('button', { name: 'Không $0.40' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.change(within(ticket).getByLabelText('Số lượng hợp đồng'), {
      target: { value: '10' },
    });
    fireEvent.click(within(ticket).getByRole('button', { name: 'Xem lại lệnh' }));
    await screen.findByRole('heading', { name: 'Xem lại lệnh Không' });
    expect(mocks.predictClient.read.planMint).toHaveBeenCalledWith(
      '0xwallet',
      expect.objectContaining({
        underlying: 'ETH',
        marketId: ethBoard.id,
        strike: 1500,
        side: 'down',
      }),
      { quantity: 10, slippageCents: 5 },
    );
    fireEvent.click(within(ticket).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog', { name: 'Phiếu dự đoán' })).not.toBeInTheDocument();
  });

  it('keeps a deep-linked strike fixed when the refreshed board has moved', async () => {
    mocks.boards = [{ ...mocks.board, referencePrice: 52_500, strike: 52_500 }];
    const detail = {
      marketId: mocks.board.id,
      underlying: 'BTC' as const,
      expiryMs: mocks.board.expiryMs,
      strike: 50_000,
      backHref: '/outcomes?view=crypto&asset=BTC',
    };
    render(<PredictLive detail={detail} />);

    expect(await screen.findByRole('heading', { name: 'BTC trên 50.000,00 USD?' })).toBeTruthy();
    expect(screen.getByText('52.500,00 USD')).toBeInTheDocument();
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    fireEvent.click(screen.getByRole('button', { name: /Mua Không/ }));
    await waitFor(() => expect(showModal).toHaveBeenCalled());
    const ticket = await screen.findByRole('dialog', { name: 'Phiếu dự đoán' });
    expect(within(ticket).getByRole('button', { name: 'Không $0.39' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.change(within(ticket).getByLabelText('Số lượng hợp đồng'), {
      target: { value: '10' },
    });
    fireEvent.click(within(ticket).getByRole('button', { name: 'Xem lại lệnh' }));
    await screen.findByRole('heading', { name: 'Xem lại lệnh Không' });

    expect(mocks.detailLoader).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ strike: 50_000 }),
    );
    expect(mocks.predictClient.read.planMint).toHaveBeenCalledWith(
      '0xwallet',
      expect.objectContaining({ marketId: mocks.board.id, strike: 50_000, side: 'down' }),
      { quantity: 10, slippageCents: 5 },
    );
  });

  it('disables trading when the fixed strike has no valid price', async () => {
    mocks.detailLoader.mockImplementation(async () => ({
      ...mocks.board,
      up: null,
      down: null,
      accepting: true,
    }));
    render(
      <PredictLive
        detail={{
          marketId: mocks.board.id,
          underlying: 'BTC',
          expiryMs: mocks.board.expiryMs,
          strike: 50_000,
          backHref: '/outcomes?view=overview',
        }}
      />,
    );

    expect(await screen.findByText('Không có báo giá hợp lệ cho mốc giá đã chọn.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mua Có/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Mua Không/ })).toBeDisabled();
    expect(mocks.predictClient.read.planMint).not.toHaveBeenCalled();
  });

  it('creates an account and deposits wallet DUSDC in one signed transaction', async () => {
    mocks.predictClient.read.balance.mockRejectedValue(
      Object.assign(new Error('not found'), { code: 'NOT_FOUND' }),
    );
    render(<PredictLive />);

    await openFunding();
    await screen.findByText(/Chưa tạo tài khoản/);
    fireEvent.change(screen.getByLabelText('Nạp DUSDC và tạo tài khoản'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại tạo tài khoản và nạp' }));

    expect(await screen.findByRole('heading', { name: 'Xem lại nạp DUSDC' })).toBeInTheDocument();
    expect(mocks.dAppKit.signAndExecuteTransaction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục tới ví ký' }));
    expect(await screen.findByText(/Sui đã xác nhận giao dịch nạp DUSDC/)).toBeInTheDocument();
    expect(mocks.predictClient.tx.deposit).toHaveBeenCalledWith('0xwallet', 3, { create: true });
    expect(mocks.suiClient.core.simulateTransaction).toHaveBeenCalledOnce();
    expect(mocks.suiClient.core.waitForTransaction).toHaveBeenCalledOnce();
  });

  it('withdraws Predict DUSDC to the wallet with a signed Testnet transaction', async () => {
    render(<PredictLive />);
    await openFunding();
    fireEvent.change(screen.getByLabelText('Rút DUSDC về ví'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại rút DUSDC' }));
    expect(await screen.findByRole('heading', { name: 'Xem lại rút DUSDC' })).toBeInTheDocument();
    expect(mocks.dAppKit.signAndExecuteTransaction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục tới ví ký' }));
    expect(await screen.findByText(/Sui đã xác nhận giao dịch rút DUSDC/)).toBeInTheDocument();
    expect(mocks.predictClient.tx.withdraw).toHaveBeenCalledWith('0xwallet', 4);
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        network: 'testnet',
        transaction: expect.objectContaining({ kind: 'withdraw-transaction' }),
      }),
    );
  });

  it('does not open the wallet if the active network changed after review', async () => {
    render(<PredictLive />);
    await openFunding();
    fireEvent.change(screen.getByLabelText('Rút DUSDC về ví'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại rút DUSDC' }));
    await screen.findByRole('heading', { name: 'Xem lại rút DUSDC' });
    mocks.network = 'mainnet';
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục tới ví ký' }));
    expect(await screen.findByText(/Ví hoặc mạng đã đổi/)).toBeInTheDocument();
    expect(mocks.dAppKit.signAndExecuteTransaction).not.toHaveBeenCalled();
  });

  it('keeps an uncertain submitted digest visible and blocks another funding action', async () => {
    mocks.suiClient.core.waitForTransaction.mockRejectedValue(new Error('timeout'));
    const view = render(<PredictLive />);
    await openFunding();
    fireEvent.change(screen.getByLabelText('Rút DUSDC về ví'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại rút DUSDC' }));
    await screen.findByRole('heading', { name: 'Xem lại rút DUSDC' });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục tới ví ký' }));
    expect(
      await screen.findByRole('heading', { name: 'Giao dịch đang chờ xác nhận' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Kiểm tra trạng thái on-chain' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem lại rút DUSDC' })).toBeDisabled();
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledOnce();
    expect(window.localStorage.length).toBeGreaterThan(0);
    view.unmount();
    render(<PredictLive />);
    await openFunding();
    expect(
      await screen.findByRole('heading', { name: 'Giao dịch đang chờ xác nhận' }),
    ).toBeInTheDocument();
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Tiếp tục dù có nguy cơ gửi trùng' }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục dù có nguy cơ gửi trùng' }));
    expect(
      screen.getByRole('button', { name: 'Kiểm tra trạng thái on-chain' }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Rút DUSDC về ví'), { target: { value: '2' } });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Xem lại rút DUSDC' })).toBeEnabled(),
    );
  });

  it('allows explicit continuation after a wallet returns no digest while retaining the intent', async () => {
    mocks.dAppKit.signAndExecuteTransaction.mockResolvedValueOnce({} as never);
    render(<PredictLive />);
    await openFunding();
    fireEvent.change(screen.getByLabelText('Rút DUSDC về ví'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại rút DUSDC' }));
    await screen.findByRole('heading', { name: 'Xem lại rút DUSDC' });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục tới ví ký' }));
    expect(await screen.findByText(/Ví chưa trả digest/)).toBeInTheDocument();
    expect(
      screen.getByRole('alert', { name: 'Giao dịch Predict cần đối chiếu' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục dù có nguy cơ gửi trùng' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Xem lại rút DUSDC' })).toBeEnabled(),
    );
    expect(window.localStorage.length).toBeGreaterThan(0);
    expect(mocks.dAppKit.signAndExecuteTransaction).toHaveBeenCalledOnce();
  });

  it('recovers saved queue records through on-chain order and settlement reads', async () => {
    mocks.boards = [];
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
    mocks.predictClient.read.settlement.mockResolvedValue({
      settled: true,
      settlementPrice: null,
      settlementPriceRaw: null,
      tickSizeRaw: 10_000_000n,
    });
    render(<PredictLive />);
    fireEvent.click(await screen.findByRole('button', { name: 'Đã quyết toán' }));
    expect(await screen.findByText('Đã quyết toán', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('Không có snapshot orderId để xác minh payout.')).toBeInTheDocument();
    expect(mocks.predictClient.read.order).toHaveBeenCalledWith(
      expect.objectContaining({ marketId: mocks.board.id, strike: 50000 }),
      71n,
    );
    expect(mocks.predictClient.read.settlement).toHaveBeenCalledOnce();
  });

  it.each([
    ['partial', '3'],
    ['full', '10'],
  ])('reviews and queues a %s close from a verified open record', async (_kind, amount) => {
    const held = {
      orderId: 8n,
      rootId: 8n,
      openedAtMs: 1_700_000_000_000n,
      quantityRaw: 10_000_000n,
    };
    const view = {
      recordId: 71n,
      record: {},
      view: { state: 'filled', sellable: true, position: held },
    };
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
    mocks.predictClient.read.order.mockResolvedValue(view);
    mocks.predictClient.read.settlement.mockResolvedValue({
      settled: false,
      settlementPrice: null,
      settlementPriceRaw: null,
      tickSizeRaw: 10_000_000n,
    });
    render(<PredictLive />);
    await openTicket();
    fireEvent.click(await screen.findByRole('button', { name: 'Bán' }));
    await screen.findByText(/Vị thế 8/);
    fireEvent.change(screen.getByLabelText('Số lượng bán 8'), { target: { value: amount } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại bán' }));
    expect(await screen.findByRole('heading', { name: 'Xem lại bán Có' })).toBeInTheDocument();
    expect(mocks.predictClient.read.planSell).toHaveBeenCalledWith(
      '0xwallet',
      expect.objectContaining({ marketId: mocks.board.id, side: 'up', strike: 50000 }),
      { recordId: 71n, quantity: Number(amount), slippageCents: 5 },
    );
    expect(screen.getByText('5,40 DUSDC sau phí lệnh')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ký lệnh bán' }));
    expect(await screen.findByText(/Lệnh bán đã được xếp hàng/)).toBeInTheDocument();
    expect(mocks.predictClient.tx.enqueuePlan).toHaveBeenCalledOnce();
    const stored = JSON.parse(
      window.localStorage.getItem('whaledex.predict.queue.v1:0xwallet') ?? '[]',
    );
    expect(stored).toContainEqual(
      expect.objectContaining({ kind: 'sell', rootId: '8', recordId: '72' }),
    );
  });
});
