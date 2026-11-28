import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OutcomesDemo } from './outcomes-demo';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (globalThis as Record<symbol, unknown>)[Symbol.for('whaledex.demo.session.bootstrap')];
});
it('loads fixture charts from the application service and filters categories', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      Response.json(
        path.endsWith('/demo/session')
          ? { persistent: true }
          : {
              mode: 'sandbox',
              markets: [
                {
                  id: 'volume',
                  chances: [50, 60],
                  volume: 100,
                  interest: 10,
                  category: 'DeFi',
                  title: 'Khối lượng mẫu?',
                  unit: 'SUI',
                  initial: '1',
                  close: '2',
                  target: '3',
                  yes: false,
                  rule: 'Dữ liệu mẫu.',
                },
              ],
            },
      ),
    ),
  );
  render(<OutcomesDemo />);
  expect(await screen.findByRole('button', { name: 'DeFi' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'DeFi' }));
  expect(screen.getByRole('img')).toHaveAccessibleName(/Diễn biến xác suất/);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'unmatched' } });
  expect(screen.queryByRole('region', { name: 'Phiên dự đoán' })).toBeNull();
});
