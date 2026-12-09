import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { MARKET } from '../lib/deepbook';
import { SwapBalanceSummary } from './swap-balance-summary';

const clientFor = (getBalance: ReturnType<typeof vi.fn>) =>
  ({ network: 'testnet', core: { getBalance } }) as unknown as SuiGrpcClient;

describe('SwapBalanceSummary', () => {
  it('does not read balances or crash when disconnected', () => {
    const getBalance = vi.fn();
    render(
      <SwapBalanceSummary client={clientFor(getBalance)} side="buy" amount="" refreshVersion={0} />,
    );

    expect(
      screen.getByText('Kết nối ví để xem số dư đầu vào, gas SUI và DEEP trả phí.'),
    ).toBeVisible();
    expect(getBalance).not.toHaveBeenCalled();
  });

  it('shows wallet input, gas, and fee balances with funding guidance when short', async () => {
    const getBalance = vi.fn(({ coinType }: { coinType?: string }) =>
      Promise.resolve({
        balance: {
          balance:
            coinType === MARKET.quote.type
              ? '50000'
              : coinType === MARKET.fee.type
                ? '0'
                : '50000000',
        },
      }),
    );
    render(
      <SwapBalanceSummary
        client={clientFor(getBalance)}
        owner="0x1"
        side="buy"
        amount="0.1"
        refreshVersion={0}
      />,
    );

    expect(await screen.findByText(/Số dư DBUSDC: 0\.05/)).toBeVisible();
    expect(screen.getByText(/SUI cho gas: 0\.05/)).toBeVisible();
    expect(screen.getByText(/DEEP: 0/)).toBeVisible();
    expect(screen.getByRole('link', { name: /Xem cách nhận token Testnet/ })).toHaveAttribute(
      'href',
      '/help#get-testnet-tokens',
    );
    expect(screen.getByRole('link', { name: 'Mở Sui Faucet ↗' })).toHaveAttribute(
      'href',
      'https://faucet.sui.io/?network=testnet',
    );
  });

  it('counts the DEEP input and fee against one combined wallet balance', async () => {
    const getBalance = vi.fn(({ coinType }: { coinType?: string }) =>
      Promise.resolve({
        balance: {
          balance: coinType === MARKET.fee.type ? '150000' : '50000000',
        },
      }),
    );
    const quote = {
      marketId: 'DEEP_DBUSDC' as const,
      owner: '0x1',
      side: 'sell' as const,
      amount: 100_000n,
      output: 1n,
      minimum: 1n,
      deepFee: 100_000n,
      inputRemainder: 0n,
      expiresAt: Date.now() + 30_000,
    };
    render(
      <SwapBalanceSummary
        client={clientFor(getBalance)}
        owner="0x1"
        side="sell"
        amount="0.1"
        refreshVersion={0}
        marketId="DEEP_DBUSDC"
        review={{ quote }}
      />,
    );

    expect(await screen.findByText(/Số dư DEEP: 0\.15/)).toBeVisible();
    expect(
      screen.getAllByRole('alert').find((alert) => alert.textContent?.includes('Thiếu DEEP')),
    ).toHaveTextContent('Thiếu DEEP để trả phí');
  });
});
