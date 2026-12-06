import { describe, expect, it, vi } from 'vitest';
import type { PredictClient } from '@mysten/deepbook-v3/predict';
import { isActivePredictMarket, loadPredictBoards, parsePredictAmount } from './predict-live';

const market = (id: string, expiry: bigint, options: Record<string, unknown> = {}) => ({
  id,
  expiryMs: expiry,
  tickSize: 0.01,
  admissionTickSize: 1,
  mintPaused: false,
  referencePrice: 40_000,
  ...options,
});

describe('Predict live data helpers', () => {
  it('accepts only open markets with a seeded reference and time to trade', () => {
    const now = 10_000;
    expect(isActivePredictMarket(market('open', 50_000n), now)).toBe(true);
    expect(isActivePredictMarket(market('paused', 50_000n, { mintPaused: true }), now)).toBe(false);
    expect(isActivePredictMarket(market('unseeded', 50_000n, { referencePrice: null }), now)).toBe(
      false,
    );
    expect(isActivePredictMarket(market('closing', 39_000n), now)).toBe(false);
  });

  it('loads BTC boards from the live client and skips other oracle feeds', async () => {
    const first = market('0xfirst', 70_000n, { referencePrice: 40_000.35, admissionTickSize: 10 });
    const unsupported = market('0xother-feed', 60_000n);
    const second = market('0xsecond', 80_000n);
    const read = {
      markets: vi.fn().mockResolvedValue([first, unsupported, second]),
      market: vi.fn(async ({ marketId }: { marketId: string }) => ({
        ...([first, unsupported, second].find(({ id }) => id === marketId) ?? first),
        nav: 125,
      })),
      price: vi.fn(async ({ marketId }: { marketId: string }) => {
        if (marketId === unsupported.id) {
          throw Object.assign(new Error('EWrongPythFeed'), { abortName: 'EWrongPythFeed' });
        }
        return marketId === first.id ? { up: 0.61, down: 0.39 } : { up: 0.48, down: 0.52 };
      }),
    };

    const boards = await loadPredictBoards({ read } as unknown as PredictClient, 0);

    expect(boards.map(({ id }) => id)).toEqual([first.id, second.id]);
    expect(boards[0]).toMatchObject({
      referencePrice: 40_000.35,
      strike: 40_000,
      up: 0.61,
      down: 0.39,
      nav: 125,
    });
    expect(read.price).toHaveBeenCalledWith(
      expect.objectContaining({ marketId: first.id, strike: 40_000 }),
    );
  });

  it('accepts positive DUSDC amounts up to six decimals', () => {
    expect(parsePredictAmount('12.345678')).toBe(12.345678);
    expect(parsePredictAmount('12,5')).toBe(12.5);
    expect(parsePredictAmount('0')).toBeNull();
    expect(parsePredictAmount('1e2')).toBeNull();
    expect(parsePredictAmount('0.0000001')).toBeNull();
  });
});
