import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Home from './page';

describe('WhaleDEX home page', () => {
  it('states the Testnet limitations and links to the separate product pages', () => {
    render(<Home />);

    const testnetBanner = screen.getByRole('region', { name: 'Môi trường thử nghiệm' });
    expect(within(testnetBanner).getByText('Sui Testnet')).toBeInTheDocument();
    expect(testnetBanner).toHaveTextContent(/token thử nghiệm không có giá trị thật/i);
    expect(screen.getByRole('link', { name: 'Bắt đầu giao dịch' })).toHaveAttribute(
      'href',
      '/trade',
    );
    const destinations = within(screen.getByRole('navigation', { name: 'Các khu vực WhaleDEX' }));
    expect(destinations.getByRole('link', { name: /Giao dịch/ })).toHaveAttribute('href', '/trade');
    expect(destinations.getByRole('link', { name: /Thị trường/ })).toHaveAttribute(
      'href',
      '/markets',
    );
    expect(destinations.getByRole('link', { name: /Lệnh của tôi/ })).toHaveAttribute(
      'href',
      '/orders',
    );
    expect(destinations.getByRole('link', { name: /Hướng dẫn/ })).toHaveAttribute('href', '/help');
  });
});
