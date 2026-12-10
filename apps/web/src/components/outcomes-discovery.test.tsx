import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PredictBoard } from '../lib/predict-live';
import { OutcomesDiscovery } from './outcomes-discovery';

const boards: PredictBoard[] = Array.from({ length: 6 }, (_, index) => ({
  id: `market-${index}`,
  underlying: index % 2 ? 'ETH' : 'BTC',
  expiryMs: BigInt(2_000_000_000_000 + index * 60_000),
  tickSize: 0.01,
  admissionTickSize: 1,
  referencePrice: index % 2 ? 4_000 : 60_000,
  strike: index % 2 ? 4_000 + index : 60_000 + index,
  nav: 100,
  up: 0.6,
  down: 0.4,
  mintPaused: false,
}));

function renderDiscovery() {
  const onTrade = vi.fn();
  render(
    <OutcomesDiscovery
      boards={boards}
      selectedId={undefined}
      onTrade={onTrade}
      onRefresh={vi.fn()}
      refreshing={false}
    />,
  );
  return { onTrade };
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/markets');
});

describe('OutcomesDiscovery', () => {
  it('restores catalog filters from the URL and shows all matching boards', async () => {
    window.history.replaceState({}, '', '/markets?tab=all&view=crypto&asset=ETH&sort=strike');
    const { onTrade } = renderDiscovery();

    expect(await screen.findByRole('heading', { name: 'Thị trường Crypto đang mở' })).toBeTruthy();
    const catalog = screen.getByRole('region', { name: 'Thị trường Crypto đang mở' });
    expect(within(catalog).getAllByRole('article')).toHaveLength(3);
    expect(window.location.search).toContain('tab=all');
    expect(window.location.search).toContain('asset=ETH');

    const firstCard = within(catalog).getAllByRole('article')[0];
    if (!firstCard) throw new Error('Expected at least one ETH card');
    const detailLink = within(firstCard).getByRole('link', { name: /ETH trên 4\.001,00 USD/ });
    expect(detailLink).toHaveAttribute(
      'href',
      expect.stringContaining('/outcomes/market/market-1?'),
    );
    expect(detailLink).toHaveAttribute('href', expect.stringContaining('strike=4001'));
    expect(detailLink).toHaveAttribute('href', expect.stringContaining('asset=ETH'));
    fireEvent.click(within(firstCard).getByRole('button', { name: /^Có/ }));
    expect(onTrade).toHaveBeenCalledWith('market-1', 'up');
  });

  it('switches views, searches live boards, and persists the controls in the URL', async () => {
    const { onTrade } = renderDiscovery();

    fireEvent.click(await screen.findByRole('button', { name: /Crypto/ }));
    expect(await screen.findByRole('heading', { name: 'Thị trường Crypto đang mở' })).toBeTruthy();
    expect(screen.getAllByRole('article')).toHaveLength(6);
    expect(window.location.search).toContain('view=crypto');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm thị trường' }), {
      target: { value: 'ETH' },
    });
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(window.location.search).toContain('q=ETH');

    fireEvent.click(screen.getByRole('button', { name: 'BTC' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/khớp với tìm kiếm/);
    expect(onTrade).not.toHaveBeenCalled();
    expect(window.location.search).toContain('asset=BTC');
  });

  it('links to the wallet outcomes portfolio', async () => {
    renderDiscovery();
    expect(await screen.findByRole('link', { name: 'Kết quả của tôi' })).toHaveAttribute(
      'href',
      '/outcomes/portfolio',
    );
  });
});
