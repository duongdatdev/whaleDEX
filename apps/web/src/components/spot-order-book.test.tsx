import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SpotOrderBook } from './spot-order-book';

it('accumulates each side from its best price and displays the spread', () => {
  render(
    <SpotOrderBook
      asks={[
        { price: 12, size: 3 },
        { price: 11, size: 4 },
      ]}
      bids={[
        { price: 9, size: 5 },
        { price: 10, size: 2 },
      ]}
    />,
  );
  const totals = (side: string) =>
    within(screen.getByRole('rowgroup', { name: side }))
      .getAllByRole('row')
      .map((row) => within(row).getAllByRole('cell')[2]?.textContent);
  expect(totals('Bên bán')).toEqual(['7', '4']);
  expect(totals('Bên mua')).toEqual(['2', '7']);
  expect(screen.getByText('Chênh lệch mua/bán').parentElement).toHaveTextContent('1 DBUSDC');
});
