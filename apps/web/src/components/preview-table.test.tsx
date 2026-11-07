import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { productPreviews } from '../lib/product-previews';
import { PreviewTable } from './preview-table';

it('reviews a vault action and clears the review when the amount changes', () => {
  const vaults = productPreviews.find(({ slug }) => slug === 'vaults')!;
  render(<PreviewTable product={vaults} />);
  fireEvent.click(screen.getByRole('button', { name: 'Chi tiết Whale Spot' }));
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
  expect(screen.getByRole('status')).toHaveTextContent('Số lượng DBUSDC: 12');
  fireEvent.change(screen.getByLabelText('Số lượng DBUSDC'), { target: { value: '2' } });
  expect(screen.queryByRole('status')).toBeNull();
});
