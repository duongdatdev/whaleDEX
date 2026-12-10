import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { RealizedPnlHistory } from './realized-pnl-history';

afterEach(cleanup);

it('subtracts the last pre-window cumulative value and offers 24 hour, 7 day, and 30 day views', () => {
  const now = 30 * 86400000;
  const { container } = render(
    <RealizedPnlHistory
      now={now}
      series={[
        { time: 0, value: 6 },
        { time: now - 12 * 3600000, value: 8 },
        { time: now - 2 * 86400000, value: 9 },
      ]}
      reasons={['Fill history is incomplete.']}
    />,
  );
  expect(screen.getByRole('img', { name: /7 ngày/ })).toBeInTheDocument();
  expect(container.querySelector('time')?.getAttribute('dateTime')).toBe(
    new Date(now - 2 * 86400000).toISOString(),
  );
  const firstPoint = container.querySelector('polyline')?.getAttribute('points')?.split(' ')[0];
  expect(Number(firstPoint?.split(',')[0])).toBeCloseTo(12 + (5 / 7) * 576);
  expect(screen.getByText('2')).toBeInTheDocument();
  expect(screen.getByText('3')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Khoảng thời gian PnL đã thực hiện'), {
    target: { value: '1' },
  });
  expect(screen.getByText('-1')).toBeInTheDocument();
  expect(screen.getByText(/Fill history is incomplete/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Khoảng thời gian PnL đã thực hiện'), {
    target: { value: '30' },
  });
  expect(screen.getByRole('img', { name: /30 ngày/ })).toBeInTheDocument();
});

it('shows an explicit empty state when there are no verified realized fills', () => {
  render(<RealizedPnlHistory now={100} series={[]} reasons={['No fills observed.']} />);
  expect(
    screen.getByText('Chưa có fill đã thực hiện trong khoảng thời gian này.'),
  ).toBeInTheDocument();
  expect(screen.getByText(/No fills observed/)).toBeInTheDocument();
});
