import { expect, it } from 'vitest';
import { calculateCrossMarketPortfolioPnl } from './portfolio-pnl-cross-market.js';
import type { PnlMark } from './portfolio-pnl-marks.js';
import type { PnlFill } from './portfolio-pnl.js';

const mark = (suiPriceE9: string, deepPriceE9: string): PnlMark => ({
  suiPriceE9,
  deepPriceE9,
  suiAsOf: 1,
  deepAsOf: 1,
});

const common = { digest: 'A'.repeat(44), feeRaw: '0', feeAsset: 'DBUSDC' as const };
const fills: PnlFill[] = [
  {
    ...common,
    id: '1',
    time: 1,
    side: 'buy',
    market: 'SUI_DBUSDC',
    baseRaw: '1000000000',
    quoteRaw: '2000000',
  },
  {
    ...common,
    id: '2',
    time: 2,
    side: 'buy',
    market: 'DEEP_SUI',
    baseRaw: '50000000',
    quoteRaw: '500000000',
  },
  {
    ...common,
    id: '3',
    time: 3,
    side: 'sell',
    market: 'DEEP_SUI',
    baseRaw: '20000000',
    quoteRaw: '300000000',
  },
];
const balances = {
  SUI: 800_000_000n,
  DBUSDC: 8_000_000n,
  DEEP: 30_000_000n,
  DBUSDT: 0n,
  WAL: 0n,
  DBTC: 0n,
};

it('recognizes both disposals and remaining FIFO basis in DBUSDC across Spot markets', () => {
  const result = calculateCrossMarketPortfolioPnl({
    fills,
    balances,
    snapshotAt: 4,
    mayBeTruncated: false,
    marks: new Map([
      [2, mark('3000000000', '30000000')],
      [3, mark('4000000000', '50000000')],
      [4, mark('4000000000', '50000000')],
    ]),
  });
  expect(result).toMatchObject({
    realized: 1.1,
    unrealized: 1.6,
    currentValue: 12.7,
    realizedSeries: [
      { time: 2, value: 0.5 },
      { time: 3, value: 1.1 },
    ],
    coverage: { unsupportedMarkets: [], unknownBasisAssets: [], complete: false },
  });
});

it('refuses invented PnL when historical conversion or inventory reconciliation is missing', () => {
  const result = calculateCrossMarketPortfolioPnl({
    fills,
    balances,
    snapshotAt: 4,
    mayBeTruncated: false,
    marks: new Map([[4, mark('4000000000', '50000000')]]),
  });
  expect(result).toMatchObject({
    realized: null,
    unrealized: null,
    currentValue: 12.7,
    realizedSeries: [],
    coverage: { unknownBasisAssets: expect.arrayContaining(['SUI', 'DEEP']) },
  });
});

it('uses the verified nine and eight decimal scales for WAL and DBTC marks', () => {
  const result = calculateCrossMarketPortfolioPnl({
    fills: [],
    balances: {
      SUI: 0n,
      DBUSDC: 0n,
      DEEP: 0n,
      DBUSDT: 0n,
      WAL: 1_000_000_000n,
      DBTC: 100_000_000n,
    },
    snapshotAt: 1,
    mayBeTruncated: false,
    marks: new Map([
      [
        1,
        {
          suiPriceE9: null,
          deepPriceE9: null,
          suiAsOf: null,
          deepAsOf: null,
          pricesE9: { WAL: '500000000', DBTC: '65000000000000' },
        },
      ],
    ]),
  });
  expect(result.currentValue).toBe(65_000.5);
});
