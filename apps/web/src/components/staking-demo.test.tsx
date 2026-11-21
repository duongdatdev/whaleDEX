import { fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
const state = vi.hoisted(() => ({
  stakes: [1200, 0],
  wallet: 10000,
  entries: [] as Array<{ name: string; action: string; amount: number }>,
}));
vi.mock('../lib/account-demo-client', () => ({
  accountDemoRequest: vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body as string);
      state.stakes[0]! += body.amount;
      state.wallet -= body.amount;
      state.entries.unshift({ name: 'Validator A', action: 'Ủy quyền', amount: body.amount });
    }
    return new Response(
      JSON.stringify(
        path.endsWith('validators')
          ? {
              validators: [
                {
                  name: 'Validator A',
                  stake: 4500000,
                  uptime: '99,98%',
                  apr: '2,91%',
                  commission: '2%',
                },
                {
                  name: 'Validator B',
                  stake: 3100000,
                  uptime: '99,91%',
                  apr: '2,85%',
                  commission: '3%',
                },
              ],
            }
          : state,
      ),
    );
  }),
}));
import { StakingDemo } from './staking-demo';
it('loads persisted staking and refreshes after a simulated delegation', async () => {
  render(<StakingDemo />);
  const input = await screen.findByLabelText('Số lượng SUI');
  fireEvent.change(input, { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mô phỏng' }));
  await screen.findByText(/Đã mô phỏng ủy quyền 2 SUI/);
  expect(state.stakes[0]).toBe(1400);
  expect(state.wallet).toBe(9800);
});
