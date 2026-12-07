import { describe, expect, it, vi } from 'vitest';
import type { PredictClient } from '@mysten/deepbook-v3/predict';
import type { ClientWithCoreApi } from '@mysten/sui/client';
import {
  createPredictClient,
  isActivePredictMarket,
  loadPredictBoards,
  parsePredictAmount,
} from './predict-live';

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
  it('creates the Testnet client with the verified ETH feed configuration', () => {
    const client = createPredictClient({} as ClientWithCoreApi);

    expect(client.cfg.underlyings.BTC).toMatchObject({ propbookUnderlyingId: 1, symbol: 'BTC' });
    expect(client.cfg.underlyings.ETH).toEqual({
      symbol: 'ETH',
      propbookUnderlyingId: 2,
      pythFeed: '0x0fecc87531e32a221c8c7f7876661374918de0fd0eca610f1ca996246537bca4',
      blockScholesValueStore: '0x0bdf3bde174059bbfc8c3f182d4313e801f4d4c63c0cde85aac5e00a56d6d0ba',
      blockScholesSviStore: '0x4caa9167f0d4e7fe1053bfbf8aca791edea8bfabafbaaab75824054910cdb31c',
    });
  });

  it('accepts only open markets with a seeded reference and time to trade', () => {
    const now = 10_000;
    expect(isActivePredictMarket(market('open', 50_000n), now)).toBe(true);
    expect(isActivePredictMarket(market('paused', 50_000n, { mintPaused: true }), now)).toBe(false);
    expect(isActivePredictMarket(market('unseeded', 50_000n, { referencePrice: null }), now)).toBe(
      false,
    );
    expect(isActivePredictMarket(market('closing', 39_000n), now)).toBe(false);
  });

  it('matches active markets to BTC and ETH by their on-chain underlying id', async () => {
    const first = market('0xfirst', 70_000n, { referencePrice: 40_000.35, admissionTickSize: 10 });
    const unsupported = market('0xunconfigured', 60_000n);
    const second = market('0xsecond', 80_000n, { referencePrice: 3_500, admissionTickSize: 10 });
    const read = {
      markets: vi.fn().mockResolvedValue([first, unsupported, second]),
      market: vi.fn(async ({ underlying, expiryMs }: { underlying: string; expiryMs: bigint }) => ({
        ...([first, second].find(({ expiryMs: expiry }) => expiry === expiryMs) ?? first),
        id: underlying === 'ETH' ? second.id : first.id,
        nav: 125,
      })),
      price: vi.fn(async ({ underlying }: { underlying: string }) => {
        return underlying === 'BTC' ? { up: 0.61, down: 0.39 } : { up: 0.48, down: 0.52 };
      }),
    };
    const suiClient = {
      core: {
        getObjects: vi.fn().mockResolvedValue({
          objects: [
            { objectId: first.id, json: { propbook_underlying_id: 1 } },
            { objectId: unsupported.id, json: { propbook_underlying_id: 3 } },
            { objectId: second.id, json: { propbook_underlying_id: 2 } },
          ],
        }),
      },
    };
    const config = {
      BTC: { symbol: 'BTC', propbookUnderlyingId: 1 },
      ETH: { symbol: 'ETH', propbookUnderlyingId: 2 },
    };

    const boards = await loadPredictBoards(
      { read, cfg: { underlyings: config } } as unknown as PredictClient,
      suiClient as never,
      0,
    );

    expect(boards.map(({ id }) => id)).toEqual([first.id, second.id]);
    expect(boards.map(({ underlying }) => underlying)).toEqual(['BTC', 'ETH']);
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
    expect(read.price).toHaveBeenCalledWith(
      expect.objectContaining({ underlying: 'ETH', marketId: second.id }),
    );
    expect(read.market).toHaveBeenCalledTimes(2);
  });

  it('accepts positive DUSDC amounts up to six decimals', () => {
    expect(parsePredictAmount('12.345678')).toBe(12.345678);
    expect(parsePredictAmount('12,5')).toBe(12.5);
    expect(parsePredictAmount('0')).toBeNull();
    expect(parsePredictAmount('1e2')).toBeNull();
    expect(parsePredictAmount('0.0000001')).toBeNull();
  });
});
