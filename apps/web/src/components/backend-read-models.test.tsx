import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AnnouncementsDemo } from './announcements-demo';
import { ExplorerDemo } from './explorer-demo';
import { LeaderboardDemo } from './leaderboard-demo';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('loads categorized demo news and retries the selected category after failure', async () => {
  const read = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue(
      Response.json({
        mode: 'demo',
        source: 'seeded',
        items: [
          {
            id: 'news',
            title: 'Thông báo mẫu',
            kind: 'Cập nhật',
            date: '2026-12-01',
            excerpt: 'Ví dụ',
            body: 'Chỉ demo',
          },
        ],
      }),
    );
  vi.stubGlobal('fetch', read);
  render(<AnnouncementsDemo />);
  await screen.findByText(/Chưa tải được/);
  fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }));
  await screen.findByText('Thông báo mẫu');
  expect(read).toHaveBeenCalledTimes(2);
});
it('ignores late Explorer results and makes bounded wallet scope visible', async () => {
  let resolveFirst!: (value: Response) => void;
  const first = new Promise<Response>((resolve) => {
    resolveFirst = resolve;
  });
  const address = '0x' + '1'.repeat(64);
  const read = vi
    .fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce(
      Response.json({
        network: 'testnet',
        wallet: { address, scope: 'wallet-balances-only', balances: [], hasMore: false },
      }),
    );
  vi.stubGlobal('fetch', read);
  render(<ExplorerDemo />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: address } });
  fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
  await screen.findByRole('heading', { name: 'Số dư ví Testnet' });
  resolveFirst(Response.json({ network: 'testnet', scope: 'recent-checkpoints', checkpoints: [] }));
  await waitFor(() => expect(screen.getByText(/Không bao gồm lịch sử ví/)).toBeInTheDocument());
  expect(screen.getByRole('heading', { name: 'Số dư ví Testnet' })).toBeInTheDocument();
});
it('uses server cursor pages and resets the cursor when period changes', async () => {
  const row = { id: 'demo-1', name: 'Trader A', rank: 1, equity: 10, pnl: 1, roi: 10, volume: 5 };
  const payload = {
    mode: 'demo',
    source: 'seeded',
    unit: 'DBUSDC',
    period: '30',
    rows: [row],
    total: 12,
    nextCursor: 'cursor-page-2',
  };
  const read = vi.fn().mockImplementation(async () => Response.json(payload));
  vi.stubGlobal('fetch', read);
  render(<LeaderboardDemo />);
  await screen.findByText('Trader A');
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
  await waitFor(() =>
    expect(String(read.mock.calls.at(-1)?.[0])).toContain('cursor=cursor-page-2'),
  );
  fireEvent.change(screen.getByLabelText('Kỳ xếp hạng'), { target: { value: '7' } });
  await waitFor(() => {
    const url = String(read.mock.calls.at(-1)?.[0]);
    expect(url).toContain('period=7');
    expect(url).not.toContain('cursor=');
  });
});
