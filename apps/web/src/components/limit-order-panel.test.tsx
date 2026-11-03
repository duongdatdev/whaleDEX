import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { LimitOrderPanel } from './limit-order-panel';

const mocks = vi.hoisted(() => {
  const owner = `0x${'1'.repeat(64)}`;
  const managerId = `0x${'2'.repeat(64)}`;
  const sign = vi.fn();
  const wait = vi.fn();
  const prepare = vi.fn();
  const connections = new Set<
    (value: { account: { address: string; chains: string[] } | null }) => void
  >();
  const networks = new Set<(value: string) => void>();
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
    prepare,
    connections,
    networks,
  };
});

vi.mock('@mysten/dapp-kit-react', () => ({
  useCurrentAccount: () => mocks.account,
  useCurrentNetwork: () => mocks.network,
  useDAppKit: () => ({
    signAndExecuteTransaction: mocks.sign,
    stores: {
      $connection: {
        get: () => ({ account: mocks.account }),
        subscribe: (listener: (value: { account: typeof mocks.account }) => void) => {
          mocks.connections.add(listener);
          return () => mocks.connections.delete(listener);
        },
      },
      $currentNetwork: {
        get: () => mocks.network,
        subscribe: (listener: (value: string) => void) => {
          mocks.networks.add(listener);
          return () => mocks.networks.delete(listener);
        },
      },
    },
  }),
}));

vi.mock('../lib/limit-order', () => ({ prepareLimitOrder: mocks.prepare }));

const digest = '1111111111111111111111111111111111111111111';
const prepared = {
  transaction: {},
  digest,
  gasEstimate: 15_000n,
  owner: mocks.owner,
  managerId: mocks.managerId,
  side: 'buy' as const,
  price: 2_500_000n,
  quantity: 1_000_000_000n,
  clientOrderId: '1729000000001001',
  timeInForce: 'POST_ONLY' as const,
  expiration: (1n << 64n) - 1n,
  takerFeeRate: 800_000n,
  makerFeeRate: 200_000n,
  minimumDeepStake: 3_000_000n,
};

function renderPanel(onConfirmed = vi.fn()) {
  return {
    onConfirmed,
    ...render(
      <LimitOrderPanel
        client={mocks.client as never}
        owner={mocks.owner}
        managerId={mocks.managerId}
        onConfirmed={onConfirmed}
      />,
    ),
  };
}

async function fillAndPreview(timeInForce = 'POST_ONLY') {
  await waitFor(() => expect(screen.getByLabelText('Giá (DBUSDC / SUI)')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Giá (DBUSDC / SUI)'), { target: { value: '2.5' } });
  fireEvent.change(screen.getByLabelText('Số lượng (SUI)'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Time-in-force'), { target: { value: timeInForce } });
  fireEvent.click(screen.getByRole('button', { name: 'Mô phỏng & xem lại lệnh' }));
  await screen.findByRole('heading', { name: 'Xem lại intent trước khi ký' });
}

function switchNetwork(network: string) {
  act(() => {
    mocks.network = network;
    mocks.client.network = network;
    mocks.networks.forEach((listener) => listener(network));
  });
}

beforeEach(() => {
  window.localStorage.clear();
  mocks.account = { address: mocks.owner, chains: ['sui:testnet'] };
  mocks.network = 'testnet';
  mocks.client.network = 'testnet';
  mocks.prepare.mockReset().mockResolvedValue(prepared);
  mocks.sign.mockReset().mockResolvedValue({ Transaction: { digest } });
  mocks.wait.mockReset().mockResolvedValue({ Transaction: { digest } });
});

it('reviews fee, maker intent and time-in-force before requesting a wallet signature', async () => {
  const { onConfirmed } = renderPanel();
  await fillAndPreview();

  expect(mocks.prepare).toHaveBeenCalledWith(
    mocks.client,
    expect.objectContaining({
      owner: mocks.owner,
      managerId: mocks.managerId,
      side: 'buy',
      price: '2.5',
      quantity: '1',
      timeInForce: 'POST_ONLY',
    }),
  );
  expect(mocks.sign).not.toHaveBeenCalled();
  expect(screen.getByText('0,02% / 0,08% · trả bằng DEEP Testnet')).toBeInTheDocument();
  expect(screen.getByText('3 DEEP')).toBeInTheDocument();
  expect(screen.getByText('0,000015 SUI')).toBeInTheDocument();
  expect(screen.getByText(mocks.owner)).toBeInTheDocument();
  expect(screen.getByText(prepared.clientOrderId)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Ký và đặt lệnh trong ví' }));
  expect(await screen.findByText('Lệnh limit đã xác nhận on-chain.')).toBeInTheDocument();
  expect(mocks.sign).toHaveBeenCalledOnce();
  expect(onConfirmed).toHaveBeenCalledOnce();
  expect(screen.getByRole('link', { name: new RegExp(digest) })).toHaveAttribute(
    'href',
    `https://suiscan.xyz/testnet/tx/${digest}`,
  );
  expect(
    window.localStorage.getItem(
      `whaledex:testnet:last-limit-order:v1:${mocks.owner}:${mocks.managerId}`,
    ),
  ).toContain(digest);
});

it.each(['GTC', 'IOC', 'FOK', 'POST_ONLY'] as const)(
  'passes the selected %s time-in-force into the reviewed builder request',
  async (timeInForce) => {
    renderPanel();
    await fillAndPreview(timeInForce);
    expect(mocks.prepare).toHaveBeenCalledWith(
      mocks.client,
      expect.objectContaining({ timeInForce }),
    );
  },
);

it('invalidates review when price changes and never signs the stale intent', async () => {
  renderPanel();
  await fillAndPreview();
  fireEvent.change(screen.getByLabelText('Giá (DBUSDC / SUI)'), { target: { value: '2.6' } });

  expect(
    screen.queryByRole('heading', { name: 'Xem lại intent trước khi ký' }),
  ).not.toBeInTheDocument();
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('keeps an unknown digest visible and blocks duplicate signing until it is checked', async () => {
  mocks.wait.mockRejectedValueOnce(new Error('RPC timeout')).mockResolvedValueOnce({
    Transaction: { digest },
  });
  renderPanel();
  await fillAndPreview();
  fireEvent.click(screen.getByRole('button', { name: 'Ký và đặt lệnh trong ví' }));

  expect(
    await screen.findByText('Chưa xác định kết quả. Hãy kiểm tra digest trước khi đặt lệnh khác.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mô phỏng & xem lại lệnh' })).toBeDisabled();
  expect(mocks.sign).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra digest' }));
  expect(await screen.findByText('Lệnh limit đã xác nhận on-chain.')).toBeInTheDocument();
  expect(mocks.sign).toHaveBeenCalledOnce();
});

it('fails closed when preflight rejects the order and does not ask the wallet to sign', async () => {
  mocks.prepare.mockRejectedValueOnce(new Error('Giá phải khớp tick size 0.000001.'));
  renderPanel();
  await waitFor(() => expect(screen.getByLabelText('Giá (DBUSDC / SUI)')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Giá (DBUSDC / SUI)'), { target: { value: '2.5' } });
  fireEvent.change(screen.getByLabelText('Số lượng (SUI)'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Mô phỏng & xem lại lệnh' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Giá phải khớp tick size');
  expect(mocks.sign).not.toHaveBeenCalled();
});

it('clears the review and blocks signing when the network changes', async () => {
  const view = renderPanel();
  await fillAndPreview();
  switchNetwork('mainnet');
  view.rerender(
    <LimitOrderPanel
      client={mocks.client as never}
      owner={mocks.owner}
      managerId={mocks.managerId}
      onConfirmed={view.onConfirmed}
    />,
  );

  expect(
    screen.queryByRole('heading', { name: 'Xem lại intent trước khi ký' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mô phỏng & xem lại lệnh' })).toBeDisabled();
  expect(mocks.sign).not.toHaveBeenCalled();
});
