import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SubAccountsDemo } from './sub-accounts-demo';

it('creates an account and transfers only within the available balance', () => {
  render(<SubAccountsDemo />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản phụ' }));
  fireEvent.change(screen.getByLabelText('Tên tài khoản'), { target: { value: 'Thử nghiệm' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản demo' }));
  expect(screen.getByRole('rowheader', { name: 'Thử nghiệm' })).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Chuyển số dư' })[1]!);
  const input = screen.getByLabelText('Số lượng DBUSDC');
  const confirm = screen.getByRole('button', { name: 'Xác nhận chuyển demo' });
  fireEvent.change(input, { target: { value: '1001' } });
  fireEvent.click(confirm);
  expect(screen.getByRole('alert')).toBeInTheDocument();
  fireEvent.change(input, { target: { value: '40,25' } });
  fireEvent.click(confirm);
  expect(screen.getByRole('status')).toHaveTextContent('40,25 DBUSDC từ Chính sang Thử nghiệm');
  expect(screen.getByText('959,75 DBUSDC')).toBeInTheDocument();
});
