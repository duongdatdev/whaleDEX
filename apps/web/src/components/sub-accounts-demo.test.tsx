import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
const backend = vi.hoisted(() => ({ transferred: false }));
vi.mock('../lib/account-demo-client', () => ({
  accountDemoRequest: vi.fn(async (path: string, init?: RequestInit) => {
    if (path.includes('transfers')) backend.transferred = true;
    const accounts = [
      { id: 'TK-01', name: 'Chính', balance: backend.transferred ? 95975 : 100000 },
      { id: 'TK-02', name: 'Chiến lược A', balance: 25000 },
      { id: 'new', name: 'Thử nghiệm', balance: 4025 },
    ];
    return new Response(
      JSON.stringify(
        init?.method === 'POST' && !path.includes('transfers')
          ? { account: { id: 'new', name: 'Thử nghiệm', balance: 0 } }
          : { accounts: backend.transferred ? accounts : accounts.slice(0, 2) },
      ),
    );
  }),
}));
import { SubAccountsDemo } from './sub-accounts-demo';

it('creates an account and transfers only within the available balance', async () => {
  render(<SubAccountsDemo />);
  fireEvent.click(await screen.findByRole('button', { name: 'Tạo tài khoản phụ' }));
  fireEvent.change(screen.getByLabelText('Tên tài khoản'), { target: { value: 'Thử nghiệm' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản demo' }));
  expect(await screen.findByRole('rowheader', { name: 'Thử nghiệm' })).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Chuyển số dư' })[1]!);
  const input = screen.getByLabelText('Số lượng DBUSDC');
  const confirm = screen.getByRole('button', { name: 'Xác nhận chuyển demo' });
  fireEvent.change(input, { target: { value: '1001' } });
  fireEvent.click(confirm);
  expect(screen.getByRole('alert')).toBeInTheDocument();
  fireEvent.change(input, { target: { value: '40,25' } });
  fireEvent.click(confirm);
  expect(await screen.findByRole('status')).toHaveTextContent(
    '40,25 DBUSDC từ Chính sang Thử nghiệm',
  );
  expect(screen.getByText('959,75 DBUSDC')).toBeInTheDocument();
});
