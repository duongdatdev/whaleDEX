import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, it, expect, vi } from 'vitest';
const backend = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../lib/account-demo-client', () => ({ accountDemoRequest: backend.request }));
import { EarnDemo } from './earn-demo';
import { initialPosition } from '../lib/earn-demo';
beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
});
it('loads the persistent position and refreshes it after a sandbox supply', async () => {
  let position = structuredClone(initialPosition);
  const entries: unknown[] = [];
  backend.request.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init) {
      const body = JSON.parse(init.body as string);
      expect(body.action).toBe('supply');
      position = {
        ...position,
        wallet: { ...position.wallet, DBUSDC: position.wallet.DBUSDC - body.amount },
        supplied: { ...position.supplied, DBUSDC: position.supplied.DBUSDC + body.amount },
      };
      entries.push({
        action: 'Cung cấp',
        asset: 'DBUSDC',
        amount: body.amount,
        time: new Date().toISOString(),
      });
    }
    return new Response(
      JSON.stringify(
        path.endsWith('markets')
          ? {
              markets: [
                { asset: 'SUI', supplyApy: 0 },
                { asset: 'DBUSDC', supplyApy: 3.2, borrowApy: 5 },
              ],
            }
          : { position, entries },
      ),
    );
  });
  render(
    <main>
      <EarnDemo description="Sandbox" />
    </main>,
  );
  await screen.findByRole('heading', { name: 'Earn', exact: true });
  fireEvent.click(screen.getAllByRole('button', { name: 'Cung cấp', exact: true })[0]!);
  fireEvent.change(screen.getByLabelText('Số lượng'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mô phỏng' }));
  await screen.findByText('Đã mô phỏng: Cung cấp 5 DBUSDC.');
  expect(position.supplied.DBUSDC).toBe(50500);
});
it('shows unavailable data instead of initial fixture balances on load failure', async () => {
  backend.request.mockRejectedValue(new Error('offline'));
  render(
    <main>
      <EarnDemo description="Sandbox" />
    </main>,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được Earn demo');
  expect(screen.queryByRole('heading', { name: 'Earn', exact: true })).not.toBeInTheDocument();
});
