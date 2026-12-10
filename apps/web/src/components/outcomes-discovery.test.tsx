import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.history.replaceState({}, '', '/markets');
});

describe('OutcomesDiscovery', () => {
  it('groups observed chart prices by market and strike', () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      scale: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const board = boards[0];
    if (!board) throw new Error('Expected a BTC market');
    const view = (current: PredictBoard) => (
      <OutcomesDiscovery
        boards={[current]}
        selectedId={undefined}
        onTrade={vi.fn()}
        onRefresh={vi.fn()}
        refreshing={false}
      />
    );
    const { rerender } = render(view(board));
    act(() => vi.advanceTimersByTime(1_000));
    rerender(view({ ...board, up: 0.65 }));
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole('img', { name: /2 mốc trong phiên/ })).toBeInTheDocument();

    rerender(view({ ...board, strike: board.strike + 1, up: 0.55 }));
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.queryByRole('img', { name: /mốc trong phiên/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Đang chờ thêm dữ liệu/)).toBeVisible();
  });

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

    fireEvent.click(screen.getByRole('button', { name: /^BTC/ }));
    expect(await screen.findByRole('status')).toHaveTextContent(/khớp với tìm kiếm/);
    expect(onTrade).not.toHaveBeenCalled();
    expect(window.location.search).toContain('asset=BTC');
  });

  it('shows live counts on the asset filter chips', async () => {
    renderDiscovery();
    expect(await screen.findByRole('button', { name: /^Tất cả/ })).toHaveTextContent('6');
    expect(screen.getByRole('button', { name: /^BTC/ })).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: /^ETH/ })).toHaveTextContent('3');
  });

  it('shows the remaining expiries in time order when markets are sorted by strike', async () => {
    window.history.replaceState({}, '', '/outcomes?sort=strike');
    renderDiscovery();

    const featured = await screen.findByRole('region', { name: 'Thị trường nổi bật' });
    const upcoming = screen.getByRole('complementary', { name: 'Các kỳ hạn kế tiếp' });
    const marketIds = within(upcoming)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href')?.match(/market-(\d)/)?.[1]);

    expect(within(featured).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining('/outcomes/market/market-1?'),
    );
    expect(marketIds).toEqual(['0', '2', '3', '4', '5']);
  });

  it('links to the wallet outcomes portfolio', async () => {
    renderDiscovery();
    expect(await screen.findByRole('link', { name: 'Kết quả của tôi' })).toHaveAttribute(
      'href',
      '/outcomes/portfolio',
    );
  });
});
