import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SwapDemo } from './swap-demo';
import { DemoWalletProvider } from './demo-wallet';
import { PortfolioOverview } from './portfolio-overview';
import { DemoSessionExplorer } from './demo-session-explorer';

it('calculates a quote, invalidates it on changes, and updates balances after confirmation', () => {
  render(
    <DemoWalletProvider>
      <SwapDemo />
      <PortfolioOverview demo />
      <DemoSessionExplorer />
    </DemoWalletProvider>,
  );
  const quote = () => fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá demo' }));
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '10' } });
  quote();
  expect(screen.getByRole('region', { name: 'Xem lại báo giá demo' })).toHaveTextContent(
    '6.352418114 SUI',
  );
  fireEvent.change(screen.getByLabelText('Trượt giá tối đa'), { target: { value: '100' } });
  expect(screen.queryByRole('region', { name: 'Xem lại báo giá demo' })).toBeNull();
  quote();
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mô phỏng' }));
  expect(screen.getByText('Khả dụng 240 DBUSDC')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Hoạt động' }));
  expect(screen.getByText('Đổi 10 DBUSDC sang 6.384339814 SUI')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Mã hoạt động mô phỏng'), { target: { value: 'swap-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
  expect(screen.getByText('swap-1 · Đổi 10 DBUSDC')).toBeInTheDocument();
  expect(screen.getByText('Nhận 6.384339814 SUI')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Đảo chiều giao dịch' }));
  expect(screen.getByText('Khả dụng 106.384339814 SUI')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Số lượng SUI'), { target: { value: '107' } });
  quote();
  expect(screen.getByRole('alert')).toHaveTextContent('vượt quá số dư');
});
