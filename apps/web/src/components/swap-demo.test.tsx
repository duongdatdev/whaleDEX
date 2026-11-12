import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SwapDemo } from './swap-demo';

it('calculates a quote, invalidates it on changes, and updates balances after confirmation', () => {
  render(<SwapDemo />);
  const quote = () => fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá demo' }));
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '10' } });
  quote();
  expect(screen.getByRole('region', { name: 'Xem lại báo giá demo' })).toHaveTextContent(
    '3.97204 SUI',
  );
  fireEvent.change(screen.getByLabelText('Trượt giá tối đa'), { target: { value: '100' } });
  expect(screen.queryByRole('region', { name: 'Xem lại báo giá demo' })).toBeNull();
  quote();
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mô phỏng' }));
  expect(screen.getByText('Khả dụng 240 DBUSDC')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Đảo chiều giao dịch' }));
  expect(screen.getByText('Khả dụng 103.992 SUI')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Số lượng SUI'), { target: { value: '104' } });
  quote();
  expect(screen.getByRole('alert')).toHaveTextContent('vượt quá số dư');
});
