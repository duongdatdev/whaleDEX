import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SpotActivity } from './spot-activity';
import { SpotFundingHint } from './spot-funding-hint';

it('shows the partial fill example in Demo and keeps live history honest', () => {
  const { rerender } = render(<SpotActivity demo />);
  fireEvent.click(screen.getByRole('button', { name: 'Lịch sử lệnh' }));
  expect(screen.getByText(/Khớp 4\/10 SUI/)).toBeInTheDocument();
  expect(screen.getByText('6 SUI')).toBeInTheDocument();
  rerender(<SpotActivity />);
  expect(screen.getByText(/chọn BalanceManager để xem lịch sử Testnet/)).toBeVisible();
  expect(screen.queryByText('6 SUI')).not.toBeInTheDocument();
});

it('opens on the balances tab when account balances are provided', () => {
  render(
    <SpotActivity
      balances={
        <div>
          <h2>Tài khoản giao dịch</h2>
          <p>Số dư khả dụng, đang khóa và đã quyết toán.</p>
        </div>
      }
    >
      <p>Lệnh mở của ví.</p>
    </SpotActivity>,
  );
  expect(screen.getByRole('button', { name: 'Số dư' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Số dư khả dụng, đang khóa và đã quyết toán.')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Lệnh mở' }));
  expect(screen.getByText('Lệnh mở của ví.')).toBeVisible();
  expect(screen.getByText('Số dư khả dụng, đang khóa và đã quyết toán.')).not.toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Số dư' }));
  expect(screen.getByText('Lệnh mở của ví.')).not.toBeVisible();
  expect(screen.getByText('Số dư khả dụng, đang khóa và đã quyết toán.')).toBeVisible();
});

it('routes a deficit to deposit only if the necessary token is in the wallet', () => {
  const { rerender } = render(<SpotFundingHint kind="input" token="DBUSDC" canDeposit />);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/assets#account-heading');
  rerender(<SpotFundingHint kind="fee" token="DBUSDC" canDeposit={false} />);
  expect(screen.getByRole('link', { name: /nhận DEEP/ })).toHaveAttribute(
    'href',
    '/help#get-testnet-tokens',
  );
  rerender(<SpotFundingHint kind="gas" token="DBUSDC" canDeposit />);
  expect(screen.getByRole('link', { name: /nhận SUI/ })).toHaveAttribute(
    'href',
    '/help#get-testnet-tokens',
  );
});
