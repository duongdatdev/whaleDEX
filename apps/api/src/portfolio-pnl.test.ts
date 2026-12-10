import { expect, it, vi } from 'vitest';
import {
  calculatePortfolioPnl,
  createPortfolioPnlFillReader,
  type PnlFill,
} from './portfolio-pnl.js';
import { testnetPools } from '@mysten/deepbook-v3';

const fill = (overrides: Partial<PnlFill>): PnlFill => ({
  id: 'SUI_DBUSDC:fill',
  digest: 'A'.repeat(44),
  market: 'SUI_DBUSDC',
  time: 1,
  side: 'buy',
  baseRaw: '2000000000',
  quoteRaw: '20000000',
  feeRaw: '0',
  feeAsset: 'DBUSDC',
  ...overrides,
});

it('calculates FIFO realized and unrealized PnL from a complete observed SUI ledger', () => {
  const pnl = calculatePortfolioPnl({
    fills: [
      fill({ id: 'buy-1', baseRaw: '2000000000', quoteRaw: '20000000' }),
      fill({ id: 'sell-1', side: 'sell', baseRaw: '1000000000', quoteRaw: '15000000', time: 2 }),
    ],
    balances: { SUI: 1000000000n, DBUSDC: 5000000n, DEEP: 0n },
    suiPrice: 12,
    mayBeTruncated: false,
  });
  expect(pnl.realized).toBe(5);
  expect(pnl.unrealized).toBe(2);
  expect(pnl.currentValue).toBe(17);
  expect(pnl.coverage.complete).toBe(false);
  expect(pnl.coverage.outsideTransfersKnown).toBe(false);
});

it('withholds basis when indexed history is bounded or current holdings do not match observed lots', () => {
  const bounded = calculatePortfolioPnl({
    fills: [fill({ baseRaw: '1000000000', quoteRaw: '10000000' })],
    balances: { SUI: 1000000000n, DBUSDC: 0n, DEEP: 0n },
    suiPrice: 12,
    mayBeTruncated: true,
  });
  expect(bounded.unrealized).toBeNull();
  expect(bounded.coverage.unknownBasisAssets).toContain('SUI');
  const transferGap = calculatePortfolioPnl({
    fills: [fill({ baseRaw: '1000000000', quoteRaw: '10000000' })],
    balances: { SUI: 2000000000n, DBUSDC: 0n, DEEP: 0n },
    suiPrice: 12,
    mayBeTruncated: false,
  });
  expect(transferGap.realized).toBeNull();
  expect(transferGap.coverage.reasons).toContain(
    'External deposits, withdrawals, and swaps are not included in this observed ledger.',
  );
});

it('leaves DEEP fees and DEEP_SUI valuations explicitly unpriced', () => {
  const pnl = calculatePortfolioPnl({
    fills: [
      fill({ feeRaw: '10000', feeAsset: 'DEEP' }),
      fill({ id: 'deep-fill', market: 'DEEP_SUI', feeRaw: '1000', feeAsset: 'DEEP' }),
    ],
    balances: { SUI: 2000000000n, DBUSDC: 20000000n, DEEP: 1000000n },
    suiPrice: 10,
    mayBeTruncated: false,
  });
  expect(pnl.realized).toBeNull();
  expect(pnl.currentValue).toBeNull();
  expect(pnl.coverage.unpricedFees).toBe(1);
  expect(pnl.coverage.unsupportedMarkets).toEqual(['DEEP_SUI']);
  expect(pnl.coverage.unknownBasisAssets).toContain('DEEP');
});

it('applies a non-DEEP sell fee in the base token to FIFO inventory exactly', () => {
  const pnl = calculatePortfolioPnl({
    fills: [
      fill({ baseRaw: '2000000000', quoteRaw: '20000000' }),
      fill({
        id: 'sell',
        side: 'sell',
        time: 2,
        baseRaw: '1000000000',
        quoteRaw: '15000000',
        feeRaw: '1000000',
        feeAsset: 'SUI',
      }),
    ],
    balances: { SUI: 999000000n, DBUSDC: 0n, DEEP: 0n },
    suiPrice: 12,
    mayBeTruncated: false,
  });
  expect(pnl.realized).toBe(4.99);
  expect(pnl.unrealized).toBeCloseTo((999000000 / 1e9) * 12 - 9.99);
});

it('keeps manager transfers and unclassified wallet activity visible as coverage gaps', () => {
  const pnl = calculatePortfolioPnl({
    fills: [fill({ baseRaw: '1000000000', quoteRaw: '10000000' })],
    balances: { SUI: 1000000000n, DBUSDC: 0n, DEEP: 0n },
    suiPrice: 12,
    mayBeTruncated: false,
    activity: {
      available: true,
      mayBeTruncated: true,
      observedActivity: 3,
      managerTransfers: [{ deltas: { SUI: '-100000000' } }],
      walletSwaps: 0,
      externalTransfers: 0,
      unclassifiedActivity: 1,
      walletGasSuiRaw: '0',
    },
  });
  expect(pnl.realized).toBeNull();
  expect(pnl.coverage).toMatchObject({
    activityAvailable: true,
    activityMayBeTruncated: true,
    observedActivity: 3,
    managerTransfers: 1,
    unclassifiedActivity: 1,
  });
  expect(pnl.coverage.reasons).toContain('A manager SUI transfer has no observed FIFO basis.');
});

it('uses raw OrderFilled event quantities and fees rather than indexer floats', async () => {
  const manager = '0x' + 'a'.repeat(64);
  const transactionDigest = 'A'.repeat(44);
  const eventPool = testnetPools.SUI_DBUSDC!.address;
  const calls: string[] = [];
  const read = vi.fn(async (input: unknown) => {
    const url = new URL(String(input));
    calls.push(url.searchParams.has('maker_balance_manager_id') ? 'maker' : 'taker');
    return Response.json(
      ['SUI_DBUSDC', 'WAL_DBUSDC'].some((market) => url.pathname.endsWith(market)) &&
        url.searchParams.has('maker_balance_manager_id')
        ? url.pathname.endsWith('WAL_DBUSDC')
          ? [
              {
                event_digest: 'event-wal',
                digest: transactionDigest,
                timestamp: 1_999_999_998_790,
                price: 1,
                base_volume: 1,
                quote_volume: 1,
                taker_is_bid: true,
                maker_balance_manager_id: manager,
                taker_balance_manager_id: '0x' + 'c'.repeat(64),
                maker_order_id: '12',
                taker_order_id: '13',
              },
            ]
          : [
              {
                event_digest: 'event-1',
                digest: transactionDigest,
                timestamp: 1_999_999_998_790,
                price: 1,
                base_volume: 1,
                quote_volume: 1,
                taker_is_bid: true,
                maker_balance_manager_id: manager,
                taker_balance_manager_id: '0x' + 'c'.repeat(64),
                maker_order_id: '12',
                taker_order_id: '13',
              },
            ]
        : [],
    );
  });
  const loadTransaction = async () => ({
    Transaction: {
      events: [
        { eventType: '0x0::balance_manager::Deposit', json: { amount: '1' } },
        {
          eventType: '0x0::order_info::OrderFilled',
          json: {
            pool_id: eventPool,
            maker_order_id: '12',
            taker_order_id: '13',
            timestamp: '1999999999000',
            base_quantity: '400000000',
            quote_quantity: '707048',
            maker_balance_manager_id: manager,
            taker_balance_manager_id: '0x' + 'c'.repeat(64),
            taker_is_bid: true,
            maker_fee: '250000',
            taker_fee: '883',
            maker_fee_is_deep: true,
            taker_fee_is_deep: false,
          },
        },
        {
          eventType: '0x0::order_info::OrderFilled',
          json: {
            pool_id: testnetPools.WAL_DBUSDC!.address,
            maker_order_id: '12',
            taker_order_id: '13',
            timestamp: '1999999999000',
            base_quantity: '500000000',
            quote_quantity: '900000000',
            maker_balance_manager_id: manager,
            taker_balance_manager_id: '0x' + 'c'.repeat(64),
            taker_is_bid: true,
            maker_fee: '1',
            taker_fee: '1',
            maker_fee_is_deep: false,
            taker_fee_is_deep: false,
          },
        },
      ],
    },
  });
  const reader = createPortfolioPnlFillReader(
    read as typeof fetch,
    () => 2_000_000_000_000,
    loadTransaction,
  );
  const result = await reader(manager);
  expect(result.fills.find((fill) => fill.market === 'SUI_DBUSDC')).toMatchObject({
    baseRaw: '400000000',
    quoteRaw: '707048',
    feeRaw: '250000',
    feeAsset: 'DEEP',
    time: 1_999_999_999_000,
  });
  expect(result.fills.find((fill) => fill.market === 'WAL_DBUSDC')).toMatchObject({
    baseRaw: '500000000',
    quoteRaw: '900000000',
    feeAsset: 'WAL',
  });
  expect(calls).toHaveLength(14);
});

it('skips self-matches and marks the observed ledger partial', async () => {
  const manager = '0x' + 'a'.repeat(64);
  const read = vi.fn(async (input: unknown) => {
    const url = new URL(String(input));
    return Response.json(
      url.pathname.endsWith('SUI_DBUSDC')
        ? [
            {
              event_digest: 'self-fill',
              digest: 'A'.repeat(44),
              timestamp: 1_999_999_999_000,
              price: 1,
              base_volume: 1,
              quote_volume: 1,
              taker_is_bid: true,
              maker_balance_manager_id: manager,
              taker_balance_manager_id: manager,
              maker_order_id: '12',
              taker_order_id: '13',
            },
          ]
        : [],
    );
  });
  const reader = createPortfolioPnlFillReader(
    read as typeof fetch,
    () => 2_000_000_000_000,
    async () => {
      throw new Error('Self-match should not request transaction data');
    },
  );
  const result = await reader(manager);
  expect(result.fills).toEqual([]);
  expect(result.skippedSelfMatches).toBe(1);
  expect(result.mayBeTruncated).toBe(true);
});
