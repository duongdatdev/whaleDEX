import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { MarketSnapshot } from '../lib/deepbook';
import { MarketDepthChart } from './market-depth-chart';

it.each(['ask', 'bid'] as const)(
  'keeps a one-sided %s book inside the plot near its best price',
  (side) => {
    const market = {
      book: {
        bid_prices: side === 'bid' ? [2, 1.99, 0.1] : [],
        ask_prices: side === 'ask' ? [2, 2.01, 100] : [],
        bid_quantities: [1, 2, 3],
        ask_quantities: [1, 2, 3],
      },
    } as MarketSnapshot;
    render(<MarketDepthChart market={market} />);
    const path = screen.getByRole('img').querySelector('.depth-line')?.getAttribute('d');
    const coordinates = path?.match(/[ML] (-?[\d.]+)/g)?.map((point) => Number(point.slice(2)));
    expect(coordinates?.length).toBeGreaterThan(2);
    expect(coordinates?.every((x) => x >= 16 - 0.001 && x <= 384 + 0.001)).toBe(true);
    expect(screen.getByText(/1 mức giá ngoài phạm vi/)).toBeInTheDocument();
  },
);
