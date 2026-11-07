import { expect, it } from 'vitest';
import { available, initialPosition, move } from './earn-demo';

it('uses collateral to bound borrowing and unlocks it after repayment', () => {
  const p = initialPosition;
  expect(available(p, 'Vay', 'DBUSDC')).toBe(10000);
  expect(move(p, 'Vay', 'DBUSDC', 10001)).toBe(p);
  const borrowed = move(p, 'Vay', 'DBUSDC', 10000);
  expect(available(borrowed, 'Rút', 'SUI')).toBe(0);
  expect(move(borrowed, 'Trả nợ', 'DBUSDC', 10000)).toEqual(p);
  expect(available(p, 'Vay', 'SUI')).toBe(0);
});

it('round trips supply and withdrawal without accepting invalid quantities', () => {
  const p = initialPosition;
  expect(move(move(p, 'Cung cấp', 'SUI', 123), 'Rút', 'SUI', 123)).toEqual(p);
  for (const amount of [-1, 0, Infinity, 1.1, 25001])
    expect(move(p, 'Cung cấp', 'DBUSDC', amount)).toBe(p);
});
