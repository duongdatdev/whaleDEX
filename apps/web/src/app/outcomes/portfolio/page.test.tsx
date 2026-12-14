import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PredictPortfolioPage from './page';

vi.mock('../../../components/site-layout', () => ({
  SiteLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../../components/testnet-product-loaders', () => ({
  PredictLoader: ({ view }: { view: string }) => <div data-testid="predict-view">{view}</div>,
}));

describe('PredictPortfolioPage', () => {
  it('loads Predict in portfolio mode inside the app main landmark', () => {
    render(PredictPortfolioPage());

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByTestId('predict-view')).toHaveTextContent('portfolio');
  });
});
