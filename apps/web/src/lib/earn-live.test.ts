import { describe, expect, it } from 'vitest';
import { calculateSupplyRate, sdkAmount } from './earn-live';

describe('live Earn calculations', () => {
  it('keeps SDK transaction amounts exact at asset precision', () => {
    expect(sdkAmount(1_250_000_000n, 9)).toBe(1.25);
    expect(sdkAmount(1_250_000n, 6)).toBe(1.25);
    expect(() => sdkAmount(0n, 6)).toThrow(/lớn hơn 0/);
    expect(() => sdkAmount(BigInt(Number.MAX_SAFE_INTEGER) + 1n, 6)).toThrow(
      /độ chính xác an toàn/,
    );
  });

  it('computes supplier APR from borrow APR, utilization, and protocol spread', () => {
    expect(calculateSupplyRate(0.12, 0.75, 0.1)).toBeCloseTo(0.081);
    expect(() => calculateSupplyRate(0.12, 0.75, 1.1)).toThrow(/không hợp lệ/);
  });
});
