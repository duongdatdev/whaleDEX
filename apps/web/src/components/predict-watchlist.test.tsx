import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parsePredictMarketRoute } from '../lib/predict-market-route';
import { PredictWatchlist, WatchPredictMarket } from './predict-watchlist';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('Predict watchlist', () => {
  it('retains the exact watched strike across views and removes it from both views', async () => {
    const market = parsePredictMarketRoute('0x123', {
      underlying: 'BTC',
      expiry: '2000000000000',
      strike: '50000',
    });
    if (!market) throw new Error('Expected a valid market');

    const detail = render(<WatchPredictMarket market={market} />);
    fireEvent.click(screen.getByRole('button', { name: 'Theo dõi' }));
    expect(screen.getByRole('button', { name: 'Theo dõi' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    detail.unmount();

    render(
      <>
        <WatchPredictMarket market={market} />
        <PredictWatchlist />
      </>,
    );
    const link = await screen.findByRole('link', { name: 'BTC trên 50.000,00 USD?' });
    expect(link).toHaveAttribute(
      'href',
      '/outcomes/market/0x123?underlying=BTC&expiry=2000000000000&strike=50000&from=watchlist',
    );
    expect(
      parsePredictMarketRoute('0x123', {
        underlying: 'BTC',
        expiry: '2000000000000',
        strike: '50000',
        from: 'watchlist',
      })?.backHref,
    ).toBe('/outcomes/watchlist');

    fireEvent.click(screen.getByRole('button', { name: /^Bỏ theo dõi/ }));
    expect(screen.getByRole('button', { name: 'Theo dõi' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Chưa có thị trường theo dõi');
  });
});
