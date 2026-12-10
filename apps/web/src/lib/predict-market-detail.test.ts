import { describe, expect, it, vi } from 'vitest';
import { loadPredictMarketDetail } from './predict-live';

const expiryMs = 2_000_000_000_000n;
const summary = {
  id: '0xabc123',
  expiryMs,
  tickSize: 0.01,
  admissionTickSize: 50,
  referencePrice: 52_500,
  nav: 100,
  mintPaused: false,
};

function makeClient(market = summary, price = { up: 0.61, down: 0.39 }) {
  return {
    read: {
      market: vi.fn().mockResolvedValue(market),
      price: vi.fn().mockResolvedValue(price),
    },
  } as unknown as Parameters<typeof loadPredictMarketDetail>[0];
}

describe('loadPredictMarketDetail', () => {
  it('reprices at the pinned strike when the board reference moves', async () => {
    const client = makeClient();
    const detail = await loadPredictMarketDetail(
      client,
      { id: summary.id, underlying: 'BTC', expiryMs, strike: 50_000 },
      1_900_000_000_000,
    );

    expect(detail?.referencePrice).toBe(52_500);
    expect(detail?.strike).toBe(50_000);
    expect(detail?.up).toBe(0.61);
    expect(client.read.price).toHaveBeenCalledWith({
      underlying: 'BTC',
      expiryMs,
      marketId: summary.id,
      strike: 50_000,
    });
  });

  it('rejects a strike outside the market admission grid without snapping it', async () => {
    const client = makeClient();
    const detail = await loadPredictMarketDetail(
      client,
      { id: summary.id, underlying: 'BTC', expiryMs, strike: 50_025 },
      1_900_000_000_000,
    );

    expect(detail).toBeNull();
    expect(client.read.price).not.toHaveBeenCalled();
  });

  it('returns no quote for invalid odds and refuses mismatched market identity', async () => {
    const invalidPriceClient = makeClient(summary, { up: Number.NaN, down: 0.4 });
    const unpriced = await loadPredictMarketDetail(
      invalidPriceClient,
      { id: summary.id, underlying: 'BTC', expiryMs, strike: 50_000 },
      1_900_000_000_000,
    );
    expect(unpriced?.up).toBeNull();
    expect(unpriced?.down).toBeNull();

    const mismatched = makeClient({ ...summary, id: '0xother' });
    expect(
      await loadPredictMarketDetail(
        mismatched,
        { id: summary.id, underlying: 'BTC', expiryMs, strike: 50_000 },
        1_900_000_000_000,
      ),
    ).toBeNull();
    expect(mismatched.read.price).not.toHaveBeenCalled();
  });

  it('preserves closed markets without requesting an executable price', async () => {
    const client = makeClient({ ...summary, mintPaused: true });
    const detail = await loadPredictMarketDetail(
      client,
      { id: summary.id, underlying: 'BTC', expiryMs, strike: 50_000 },
      1_900_000_000_000,
    );

    expect(detail?.accepting).toBe(false);
    expect(detail?.up).toBeNull();
    expect(client.read.price).not.toHaveBeenCalled();
  });
});
