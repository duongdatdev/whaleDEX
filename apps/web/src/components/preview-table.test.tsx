import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { productPreviews } from '../lib/product-previews';
import { PreviewTable } from './preview-table';

it('reviews a sub-account action and clears the review when the amount changes', () => {
  const subAccounts = productPreviews.find(({ slug }) => slug === 'subAccounts')!;
  render(<PreviewTable product={subAccounts} />);
  fireEvent.click(screen.getByRole('button', { name: 'Chi tiết Chính' }));
  fireEvent.change(screen.getByLabelText('Tên tài khoản'), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
  expect(screen.getByRole('status')).toHaveTextContent('Tên tài khoản: 12');
  fireEvent.change(screen.getByLabelText('Tên tài khoản'), { target: { value: '2' } });
  expect(screen.queryByRole('status')).toBeNull();
});
