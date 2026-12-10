import { describe, expect, it } from 'vitest';
import { parsePredictMarketRoute } from './predict-market-route';

describe('parsePredictMarketRoute', () => {
  it('validates market identity and reconstructs only allowed discovery context', () => {
    expect(
      parsePredictMarketRoute('0xabc123', {
        underlying: 'ETH',
        expiry: '2000000000000',
        strike: '1500.25',
        view: 'crypto',
        asset: 'ETH',
        sort: 'strike',
        q: '1500',
        returnTo: 'https://example.test',
      }),
    ).toEqual({
      marketId: '0xabc123',
      underlying: 'ETH',
      expiryMs: 2_000_000_000_000n,
      strike: 1500.25,
      backHref: '/outcomes?view=crypto&asset=ETH&sort=strike&q=1500',
    });
  });

  it.each([
    [
      'invalid market id',
      'market',
      { underlying: 'BTC', expiry: '2000000000000', strike: '50000' },
    ],
    ['missing identity', '0xabc', { underlying: 'BTC', expiry: '2000000000000' }],
    ['unknown asset', '0xabc', { underlying: 'SOL', expiry: '2000000000000', strike: '50000' }],
    ['invalid expiry', '0xabc', { underlying: 'BTC', expiry: '1e12', strike: '50000' }],
    ['invalid strike', '0xabc', { underlying: 'BTC', expiry: '2000000000000', strike: 'NaN' }],
  ])('rejects %s', (_name, marketId, params) => {
    expect(parsePredictMarketRoute(marketId, params)).toBeNull();
  });
});
