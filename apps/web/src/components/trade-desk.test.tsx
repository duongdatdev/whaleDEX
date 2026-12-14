import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { TradeDesk } from './trade-desk';
import { MARKET } from '../lib/deepbook';

const mocks = vi.hoisted(() => {
  const account = { address: `0x${'1'.repeat(64)}`, chains: ['sui:testnet'] };
  const wait = vi.fn();
  const getBalance = vi.fn(() => Promise.resolve({ balance: { balance: '1000000000' } }));
  return {
    account,
    current: account as typeof account | null,
    network: 'testnet',
    quote: vi.fn(),
    prepare: vi.fn(),
    sign: vi.fn(),
    wait,
    client: { network: 'testnet', core: { waitForTransaction: wait, getBalance } },
    market: vi.fn(),
    connections: new Set<(value: { account: typeof account | null }) => void>(),
    networks: new Set<(value: string) => void>(),
  };
});
vi.mock('@mysten/dapp-kit-react', () => {
  const kit = {
    signAndExecuteTransaction: mocks.sign,
    stores: {
      $connection: {
        get: () => ({ account: mocks.current }),
        subscribe: (listener: (value: { account: typeof mocks.current }) => void) => {
          mocks.connections.add(listener);
          listener({ account: mocks.current });
          return () => mocks.connections.delete(listener);
        },
      },
      $currentNetwork: {
        get: () => mocks.network,
        subscribe: (listener: (value: string) => void) => {
          mocks.networks.add(listener);
          listener(mocks.network);
          return () => mocks.networks.delete(listener);
        },
      },
    },
  };
  return {
    useCurrentAccount: () => mocks.current,
    useCurrentClient: () => mocks.client,
    useCurrentNetwork: () => mocks.network,
    useDAppKit: () => kit,
  };
});
vi.mock('../lib/deepbook', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/deepbook')>()),
  quoteSwap: mocks.quote,
  prepareSwap: mocks.prepare,
  readMarket: mocks.market,
}));
const digest = 'A'.repeat(44);
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(input, 'http://localhost');
      if (!url.pathname.startsWith('/api/transaction-status/'))
        return new Response('{}', { status: 503 });
      const result = await mocks.wait({ digest: url.pathname.split('/').at(-1) });
      const outcome = result.Transaction ?? result.FailedTransaction;
      return new Response(
        JSON.stringify({
          digest: outcome.digest,
          owner: url.searchParams.get('owner'),
          network: 'testnet',
          status: result.FailedTransaction ? 'failed' : 'confirmed',
        }),
        { status: 200 },
      );
    }),
  );
  mocks.current = mocks.account;
  mocks.network = 'testnet';
  mocks.client.network = 'testnet';
  mocks.market.mockResolvedValue({
    book: {
      bid_prices: [1.49],
      bid_quantities: [20],
      ask_prices: [1.51],
      ask_quantities: [20],
    },
    params: { lotSize: 0.1, minSize: 1 },
    updatedAt: Date.now(),
  });
  mocks.quote.mockResolvedValue({
    marketId: 'SUI_DBUSDC',
    owner: mocks.account.address,
    side: 'buy',
    amount: 2000000n,
    output: 1300000000n,
    minimum: 1293500000n,
    deepFee: 60028n,
    inputRemainder: 0n,
    expiresAt: Date.now() + 30000,
  });
  mocks.prepare.mockResolvedValue({ transaction: {}, digest, gasEstimate: 10000n });
  mocks.sign.mockResolvedValue({ Transaction: { digest } });
  mocks.wait.mockResolvedValue({ Transaction: { digest } });
});
async function preview(confirmImpact = true) {
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Lấy quote & mô phỏng'));
  await screen.findByText('Xem lại trước khi ký');
  const checkbox = screen.queryByRole('checkbox');
  if (confirmImpact && checkbox) {
    await waitFor(() => expect(checkbox).toBeEnabled());
    fireEvent.click(checkbox);
  }
}

it('focuses the prepared Swap review and clears it when reversing direction', async () => {
  render(<TradeDesk view="trade" onConfirmed={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem lại giao dịch' }));
  const review = await screen.findByRole('region', { name: 'Xem lại giao dịch' });
  await waitFor(() => expect(review).toHaveFocus());

  fireEvent.click(screen.getByRole('button', { name: 'Đảo chiều giao dịch' }));
  expect(screen.getByLabelText('Số lượng SUI')).toHaveValue('');
  expect(screen.queryByRole('region', { name: 'Xem lại giao dịch' })).not.toBeInTheDocument();
  expect(mocks.sign).not.toHaveBeenCalled();
});
function switchAccount(account: typeof mocks.current) {
  act(() => {
    mocks.current = account;
    mocks.connections.forEach((listener) => listener({ account }));
  });
}
function switchNetwork(network: string) {
  act(() => {
    mocks.network = network;
    mocks.client.network = network;
    mocks.networks.forEach((listener) => listener(network));
  });
}
it('reviews and signs once, then confirms only after the chain response', async () => {
  let confirm!: (value: unknown) => void;
  mocks.wait.mockReturnValue(
    new Promise((resolve) => {
      confirm = resolve;
    }),
  );
  const onConfirmed = vi.fn();
  render(<TradeDesk onConfirmed={onConfirmed} />);
  await preview();
  expect(mocks.sign).not.toHaveBeenCalled();
  const button = screen.getByText('Xác nhận & ký trong ví');
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText('Đã gửi, đang chờ xác nhận');
  expect(mocks.sign).toHaveBeenCalledTimes(1);
  expect(onConfirmed).not.toHaveBeenCalled();
  await act(async () => {
    confirm({ Transaction: { digest } });
  });
  expect(screen.getByText('Đã xác nhận on-chain')).toBeInTheDocument();
  expect(onConfirmed).toHaveBeenCalledOnce();
});
it('shows network and allowlisted coin types in the pre-sign review', async () => {
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();

  expect(screen.getByText('Mạng ký: Sui Testnet · DeepBookV3')).toBeInTheDocument();
  expect(screen.getByText('Coin gửi')).toBeInTheDocument();
  expect(screen.getByText('Coin nhận')).toBeInTheDocument();
  expect(screen.getByText('Coin trả phí')).toBeInTheDocument();
  expect(screen.getByText('DEEP · Testnet')).toBeInTheDocument();
  expect(screen.getByText(MARKET.quote.type)).toBeInTheDocument();
  expect(screen.getByText(MARKET.base.type)).toBeInTheDocument();
  expect(screen.getByText(MARKET.fee.type)).toBeInTheDocument();
  expect(screen.getByText(`Người nhận: ${mocks.account.address}`)).toBeInTheDocument();
});
it('shows sourced price impact and requires confirmation above one percent', async () => {
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview(false);

  expect(screen.getByText(/Tác động giá ước tính/)).toHaveTextContent('+2,57%');
  expect(screen.getByText(/mid-price từ best bid\/ask DeepBookV3/)).toBeInTheDocument();
  const signButton = screen.getByText('Xác nhận & ký trong ví');
  expect(signButton).toBeDisabled();
  expect(mocks.sign).not.toHaveBeenCalled();

  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Xác nhận tiếp tục với tác động giá trên 1 phần trăm' }),
  );
  expect(signButton).toBeEnabled();
});
it('invalidates review on changed input or wallet account', async () => {
  const view = render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  switchAccount({ ...mocks.account, address: `0x${'2'.repeat(64)}` });
  view.rerender(<TradeDesk onConfirmed={vi.fn()} />);
  expect(screen.queryByText('Xác nhận & ký trong ví')).not.toBeInTheDocument();
  switchAccount(mocks.account);
  view.rerender(<TradeDesk onConfirmed={vi.fn()} />);
  expect(screen.queryByText('Xác nhận & ký trong ví')).not.toBeInTheDocument();
  await preview();
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '3' } });
  expect(screen.queryByText('Xác nhận & ký trong ví')).not.toBeInTheDocument();
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('discards an in-flight quote after leaving and returning to the same account', async () => {
  let resolveQuote!: (value: unknown) => void;
  const quote = await mocks.quote();
  mocks.quote.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveQuote = resolve;
    }),
  );
  const view = render(<TradeDesk onConfirmed={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Lấy quote & mô phỏng'));
  switchAccount(null);
  view.rerender(<TradeDesk onConfirmed={vi.fn()} />);
  switchAccount(mocks.account);
  view.rerender(<TradeDesk onConfirmed={vi.fn()} />);
  await act(async () => {
    resolveQuote(quote);
  });
  expect(screen.queryByText('Xác nhận & ký trong ví')).not.toBeInTheDocument();
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('discards an in-flight quote when the network changes away and back', async () => {
  let resolveQuote!: (value: unknown) => void;
  const quote = await mocks.quote();
  mocks.quote.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveQuote = resolve;
    }),
  );
  const view = render(<TradeDesk onConfirmed={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Lấy quote & mô phỏng'));
  switchNetwork('mainnet');
  switchNetwork('testnet');
  view.rerender(<TradeDesk onConfirmed={vi.fn()} />);
  await act(async () => resolveQuote(quote));
  expect(screen.queryByText('Xem lại trước khi ký')).not.toBeInTheDocument();
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('clears an existing review and blocks signing outside Testnet', async () => {
  const view = render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  switchNetwork('mainnet');
  view.rerender(<TradeDesk onConfirmed={vi.fn()} />);
  expect(screen.queryByText('Xem lại trước khi ký')).not.toBeInTheDocument();
  expect(screen.getByText('Lấy quote & mô phỏng')).toBeDisabled();
  expect(mocks.sign).not.toHaveBeenCalled();
});

it.each([{}, { Transaction: { digest: 'B'.repeat(44) } }])(
  'keeps incomplete or mismatched transaction responses unknown',
  async (result) => {
    mocks.wait.mockResolvedValue(result);
    const onConfirmed = vi.fn();
    render(<TradeDesk onConfirmed={onConfirmed} />);
    await preview();
    fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
    await screen.findByText(/Chưa xác định kết quả/);
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(screen.getByText('Lấy quote & mô phỏng')).toBeDisabled();
  },
);

it('keeps tracking a submitted transaction after the connected account changes', async () => {
  let confirm!: (value: unknown) => void;
  mocks.wait.mockReturnValue(
    new Promise((resolve) => {
      confirm = resolve;
    }),
  );
  const onConfirmed = vi.fn();
  const view = render(<TradeDesk onConfirmed={onConfirmed} />);
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText('Đã gửi, đang chờ xác nhận');
  switchAccount({ ...mocks.account, address: `0x${'2'.repeat(64)}` });
  view.rerender(<TradeDesk onConfirmed={onConfirmed} />);
  await act(async () => {
    confirm({ Transaction: { digest } });
  });
  expect(screen.queryByRole('region', { name: 'Lịch sử giao dịch' })).not.toBeInTheDocument();
  switchAccount(null);
  view.rerender(<TradeDesk onConfirmed={onConfirmed} />);
  expect(screen.getByRole('region', { name: 'Lịch sử giao dịch' })).toHaveTextContent(
    'Đã xác nhận',
  );
  expect(screen.getByRole('region', { name: 'Lịch sử giao dịch' })).toHaveTextContent(
    mocks.account.address,
  );
  expect(onConfirmed).toHaveBeenCalledOnce();
});
it('keeps tracking a submitted transaction after the network changes', async () => {
  let confirm!: (value: unknown) => void;
  mocks.wait.mockReturnValue(
    new Promise((resolve) => {
      confirm = resolve;
    }),
  );
  const onConfirmed = vi.fn();
  const view = render(<TradeDesk onConfirmed={onConfirmed} />);
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText('Đã gửi, đang chờ xác nhận');
  switchNetwork('mainnet');
  view.rerender(<TradeDesk onConfirmed={onConfirmed} />);
  await act(async () => {
    confirm({ Transaction: { digest } });
  });
  expect(screen.queryByRole('region', { name: 'Lịch sử giao dịch' })).not.toBeInTheDocument();
  switchNetwork('testnet');
  view.rerender(<TradeDesk onConfirmed={onConfirmed} />);
  expect(screen.getByRole('region', { name: 'Lịch sử giao dịch' })).toHaveTextContent(
    'Đã xác nhận',
  );
  expect(onConfirmed).toHaveBeenCalledOnce();
});
it('blocks a stale quote at click time even before the countdown rerenders', async () => {
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31000);
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText(/Quote hết hạn hoặc tài khoản đã đổi/);
  expect(mocks.sign).not.toHaveBeenCalled();
  clock.mockRestore();
});
it('keeps an unknown send result and digest without resubmitting', async () => {
  mocks.sign.mockRejectedValue(new Error('transport lost'));
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText(/Chưa xác định kết quả/);
  expect(
    Object.keys(localStorage).some(
      (key) =>
        key.startsWith('whaledex:transaction:v2:') && localStorage.getItem(key)?.includes(digest),
    ),
  ).toBe(true);
  expect(screen.getByText('Lấy quote & mô phỏng')).toBeDisabled();
  expect(mocks.sign).toHaveBeenCalledOnce();
});
it('keeps the submitted digest unknown when the RPC lookup is unavailable', async () => {
  mocks.wait.mockRejectedValueOnce(new Error('RPC unavailable'));
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));

  await screen.findByText(/Chưa xác định kết quả/);
  expect(
    Object.keys(localStorage).some(
      (key) =>
        key.startsWith('whaledex:transaction:v2:') && localStorage.getItem(key)?.includes(digest),
    ),
  ).toBe(true);
  expect(mocks.sign).toHaveBeenCalledOnce();
  expect(screen.getByText('Lấy quote & mô phỏng')).toBeDisabled();
});

it('keeps unknown transaction history and requires explicit confirmation to proceed', async () => {
  mocks.sign.mockRejectedValue(new Error('transport lost'));
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText(/Chưa xác định kết quả/);

  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByText('Tiếp tục dù có nguy cơ gửi trùng'));
  expect(confirm).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.getByText(/Đã chủ động tiếp tục/)).toBeInTheDocument());
  expect(localStorage.getItem('whaledex:testnet:last-swap')).toBeNull();
  expect(mocks.sign).toHaveBeenCalledOnce();
  confirm.mockRestore();
});

it('does not let an old tab lookup downgrade a later confirmed history record', async () => {
  let finishUnknown!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      if (input.includes(digest))
        return new Promise<Response>((resolve) => (finishUnknown = resolve));
      return Promise.resolve(new Response('{}', { status: 503 }));
    }),
  );
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText('Đã gửi, đang chờ xác nhận');

  const stored = Object.keys(localStorage).find((key) =>
    key.startsWith('whaledex:transaction:v2:'),
  )!;
  localStorage.setItem(
    stored,
    JSON.stringify({
      network: 'testnet',
      digest,
      owner: mocks.account.address,
      status: 'confirmed',
      updatedAt: Date.now() + 10,
    }),
  );
  await act(async () => {
    finishUnknown(new Response('{}', { status: 503 }));
  });
  expect(JSON.parse(localStorage.getItem(stored)!).status).toBe('confirmed');
});
it('reports explicit wallet rejection and failed on-chain transactions distinctly', async () => {
  mocks.sign.mockRejectedValue({ code: 4001 });
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText('Đã từ chối ký');
  const failedDigest = 'B'.repeat(44);
  mocks.prepare.mockResolvedValue({ transaction: {}, digest: failedDigest, gasEstimate: 10000n });
  mocks.sign.mockResolvedValue({ FailedTransaction: { digest: failedDigest } });
  mocks.wait.mockResolvedValue({ FailedTransaction: { digest: failedDigest } });
  await preview();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText('Giao dịch thất bại on-chain');
});
it.each([
  ['gas', 'Thiếu token đầu vào hoặc SUI dự phòng gas (0,1 SUI).'],
  ['input', 'Thiếu token đầu vào hoặc SUI dự phòng gas (0,1 SUI).'],
  ['DEEP fee', 'Thiếu DEEP Testnet để trả phí giao dịch.'],
])('blocks a transaction with insufficient %s during preflight', async (_missing, message) => {
  mocks.prepare.mockRejectedValue(new Error(message));
  render(<TradeDesk onConfirmed={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Lấy quote & mô phỏng'));
  await screen.findByText(message);
  expect(mocks.prepare).toHaveBeenCalledOnce();
  expect(mocks.sign).not.toHaveBeenCalled();
});
it('fails closed and hides RPC endpoint details when preflight reads fail', async () => {
  mocks.quote.mockRejectedValue(new Error('https://rpc.testnet.sui.io request failed'));
  render(<TradeDesk onConfirmed={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Lấy quote & mô phỏng'));

  await screen.findByText('Không thể chuẩn bị giao dịch. Kiểm tra kết nối và thử lại.');
  expect(screen.queryByText(/https?:\/\//)).not.toBeInTheDocument();
  expect(mocks.prepare).not.toHaveBeenCalled();
  expect(mocks.sign).not.toHaveBeenCalled();
});
it('allows a slippage-bounded quote when the order book lacks a price impact reference', async () => {
  mocks.market.mockResolvedValue({
    book: { bid_prices: [], bid_quantities: [], ask_prices: [], ask_quantities: [] },
    params: { lotSize: 0.1, minSize: 1 },
    updatedAt: Date.now(),
  });
  render(<TradeDesk onConfirmed={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  fireEvent.click(screen.getByText('Lấy quote & mô phỏng'));
  await screen.findByText('Xem lại trước khi ký');
  expect(screen.getByText(/quote vẫn bị giới hạn theo mức trượt giá đã chọn/)).toBeInTheDocument();
  expect(mocks.prepare).toHaveBeenCalledOnce();
  expect(mocks.sign).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText('Đã xác nhận on-chain');
  expect(mocks.sign).toHaveBeenCalledOnce();
});
it('restores a pending digest after reload and can recheck without a wallet', async () => {
  localStorage.setItem(
    'whaledex:testnet:last-swap',
    JSON.stringify({ digest, owner: mocks.account.address, status: 'submitted' }),
  );
  mocks.current = null;
  render(<TradeDesk onConfirmed={vi.fn()} />);
  fireEvent.click(screen.getByText('Kiểm tra lại trạng thái'));
  await waitFor(() => expect(screen.getByText('Đã xác nhận on-chain')).toBeInTheDocument());
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('recovers a stored digest after reconnect without submitting it again', async () => {
  localStorage.setItem(
    'whaledex:testnet:last-swap',
    JSON.stringify({ digest, owner: mocks.account.address, status: 'submitted' }),
  );
  mocks.current = null;
  const view = render(<TradeDesk onConfirmed={vi.fn()} />);
  mocks.current = mocks.account;
  view.rerender(<TradeDesk onConfirmed={vi.fn()} />);
  await screen.findByText('Đã xác nhận on-chain');
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('keeps another wallet transaction isolated from the connected wallet', async () => {
  const otherOwner = `0x${'2'.repeat(64)}`;
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:${otherOwner}:${digest}`,
    JSON.stringify({
      network: 'testnet',
      digest,
      owner: otherOwner,
      action: 'Lệnh cũ',
      status: 'unknown',
      updatedAt: 1,
    }),
  );
  mocks.current = { ...mocks.account, address: `0x${'3'.repeat(64)}` };
  render(<TradeDesk view="trade" onConfirmed={vi.fn()} />);

  expect(screen.queryByRole('region', { name: 'Lịch sử giao dịch' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  expect(screen.getByRole('button', { name: 'Xem lại giao dịch' })).toBeEnabled();
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('does not let an unresolved staking transaction block spot trading', () => {
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:staking:${mocks.account.address}:${digest}`,
    JSON.stringify({
      network: 'testnet',
      scope: 'staking',
      digest,
      owner: mocks.account.address,
      action: 'staking:stake',
      status: 'unknown',
      updatedAt: 1,
    }),
  );
  render(<TradeDesk view="trade" onConfirmed={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  expect(screen.getByRole('button', { name: 'Xem lại giao dịch' })).toBeEnabled();
  expect(screen.queryByRole('region', { name: 'Lịch sử giao dịch' })).not.toBeInTheDocument();
});

it('keeps a continued unknown digest checkable and updates it if it confirms later', async () => {
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:${mocks.account.address}:${digest}`,
    JSON.stringify({
      network: 'testnet',
      digest,
      owner: mocks.account.address,
      status: 'unknown',
      updatedAt: 1,
    }),
  );
  mocks.current = null;
  render(<TradeDesk onConfirmed={vi.fn()} />);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByText('Tiếp tục dù có nguy cơ gửi trùng'));
  await screen.findByText(/Đã chủ động tiếp tục/);
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
  await screen.findByText('Đã xác nhận on-chain');
  expect(mocks.sign).not.toHaveBeenCalled();
  confirm.mockRestore();
});

it('keeps the transaction digest visible when browser storage rejects writes', async () => {
  render(<TradeDesk onConfirmed={vi.fn()} />);
  await preview();
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage quota exceeded');
  });
  fireEvent.click(screen.getByText('Xác nhận & ký trong ví'));
  await screen.findByText('Đã xác nhận on-chain');
  expect(
    screen
      .getAllByRole('alert')
      .some((alert) => alert.textContent?.includes('có thể không còn sau khi tải lại')),
  ).toBe(true);
  expect(screen.getByRole('link', { name: `${digest} ↗` })).toBeInTheDocument();
  setItem.mockRestore();
});

it('combines funding activity into one latest-first list with accessible full identifiers and recovery controls', async () => {
  const owner = mocks.account.address;
  const olderDigest = 'B'.repeat(44);
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:trading:${owner}:${olderDigest}`,
    JSON.stringify({
      network: 'testnet',
      scope: 'trading',
      digest: olderDigest,
      owner,
      action: 'Nạp vào tài khoản',
      status: 'confirmed',
      updatedAt: 1,
    }),
  );
  localStorage.setItem(
    `whaledex:transaction:v2:testnet:trading:${owner}:${digest}`,
    JSON.stringify({
      network: 'testnet',
      scope: 'trading',
      digest,
      owner,
      action: 'Rút về ví',
      status: 'unknown',
      updatedAt: 2,
    }),
  );
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })));
  render(<TradeDesk view="funding" onConfirmed={vi.fn()} />);

  expect(screen.getAllByRole('region', { name: 'Lịch sử giao dịch' })).toHaveLength(1);
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
    'Giao dịch',
    'Thời gian',
    'Ví',
    'Mã giao dịch',
    'Trạng thái',
  ]);
  expect(screen.getByText('Mới nhất')).toBeInTheDocument();
  expect(screen.getAllByLabelText(`Ví đầy đủ ${owner}`)).toHaveLength(2);
  expect(
    screen.getByRole('link', { name: `Mở Digest ${digest} trên SuiScan, mở tab mới` }),
  ).toHaveAttribute('href', `https://suiscan.xyz/testnet/tx/${digest}`);
  expect(screen.getByText('Chưa rõ')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Kiểm tra trạng thái' })).toBeInTheDocument();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục dù có nguy cơ gửi trùng' }));
  expect(confirm).toHaveBeenCalledOnce();
  expect(await screen.findByText('Đã tiếp tục có cảnh báo')).toBeInTheDocument();
  confirm.mockRestore();
  vi.unstubAllGlobals();
});
