import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { productPreviews } from '../lib/product-previews';
import { PreviewTable } from './preview-table';

it('reviews an earn action and clears the review when the amount changes', () => {
  const earn = productPreviews.find(({ slug }) => slug === 'earn')!;
  render(<PreviewTable product={earn} />);
  fireEvent.click(screen.getByRole('button', { name: 'DBUSDC' }));
  fireEvent.change(screen.getByLabelText('Số lượng'), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
  expect(screen.getByRole('status')).toHaveTextContent('Số lượng: 12');
  fireEvent.change(screen.getByLabelText('Số lượng'), { target: { value: '2' } });
  expect(screen.queryByRole('status')).toBeNull();
});
