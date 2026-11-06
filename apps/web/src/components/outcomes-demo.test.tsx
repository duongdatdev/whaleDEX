import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { OutcomesDemo } from './outcomes-demo';

afterEach(cleanup);

it('keeps the ticket bound to the filtered market and shows personal picks', () => {
  render(<OutcomesDemo />);
  fireEvent.click(screen.getByRole('button', { name: 'DeFi' }));
  fireEvent.click(screen.getByRole('button', { name: 'Không' }));
  fireEvent.click(screen.getByRole('button', { name: 'Của tôi' }));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByRole('button', { name: /Khối lượng Spot/ })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'unmatched' } });
  expect(screen.queryByRole('region', { name: 'Phiên dự đoán' })).toBeNull();
});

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
