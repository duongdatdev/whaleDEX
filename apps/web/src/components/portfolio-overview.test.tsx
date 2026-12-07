import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { PortfolioOverview } from './portfolio-overview';
import { DemoWalletProvider } from './demo-wallet';

afterEach(cleanup);

it('switches periods and recalculates the demo profit series', () => {
  render(<PortfolioOverview demo />, { wrapper: DemoWalletProvider });
  fireEvent.change(screen.getByLabelText('Khoảng thời gian'), { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lãi/lỗ' }));
  expect(screen.getByRole('img')).toHaveAccessibleName('Lãi/lỗ, 7 ngày, từ 0 đến 59 DBUSDC');
  fireEvent.click(screen.getByRole('button', { name: 'Hoạt động' }));
  expect(screen.getByRole('button', { name: 'Lịch sử khớp' })).toBeInTheDocument();
});

it('keeps simulated valuations out of the Testnet overview', () => {
  render(<PortfolioOverview demo={false} />, { wrapper: DemoWalletProvider });
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByRole('link', { name: 'Xem biểu đồ demo' })).toHaveAttribute(
    'href',
    '/assets?mode=demo',
  );
});
