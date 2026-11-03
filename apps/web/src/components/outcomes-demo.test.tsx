import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { OutcomesDemo } from './outcomes-demo';

it('keeps each demo market independent and resets the resolved pick', () => {
  render(<OutcomesDemo />);
  const button = (name: string | RegExp) => screen.getByRole('button', { name });
  fireEvent.click(button('Có'));
  fireEvent.click(button('Kết thúc phiên demo'));
  expect(screen.getByRole('status')).toHaveTextContent('đúng');
  fireEvent.click(button(/Khối lượng Spot/));
  expect(button('Kết thúc phiên demo')).toBeDisabled();
  fireEvent.click(button('Có'));
  fireEvent.click(button('Kết thúc phiên demo'));
  expect(screen.getByRole('status')).toHaveTextContent('sai');
  fireEvent.click(button('Thử lại'));
  expect(button('Kết thúc phiên demo')).toBeDisabled();
});
