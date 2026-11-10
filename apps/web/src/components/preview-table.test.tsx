import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { productPreviews } from '../lib/product-previews';
import { PreviewTable } from './preview-table';

it('reviews a referral action and clears the review when the amount changes', () => {
  const referrals = productPreviews.find(({ slug }) => slug === 'referrals')!;
  render(<PreviewTable product={referrals} />);
  fireEvent.click(screen.getByRole('button', { name: 'Chi tiết WHALE-DEMO' }));
  fireEvent.change(screen.getByLabelText('Mã giới thiệu'), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
  expect(screen.getByRole('status')).toHaveTextContent('Mã giới thiệu: 12');
  fireEvent.change(screen.getByLabelText('Mã giới thiệu'), { target: { value: '2' } });
  expect(screen.queryByRole('status')).toBeNull();
});
