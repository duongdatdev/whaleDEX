import { expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { PnlMark } from './portfolio-pnl-marks.js';
import { createTestStore } from './test-store.js';
const owner = '0x' + 'a'.repeat(64);
it('publishes a separate estimate from verified transfers and prior Testnet trade prices', async () => {
  const manager = '0x' + 'c'.repeat(64);
  const token = 'b'.repeat(64);
  const store = createTestStore();
  const now = Date.UTC(2026, 11, 10);
  const depositedAt = now - 30 * 86400000;
  const filledAt = now - 60_000;
  const previousTrade = now - 86400000;
  await store.update(
    'wallet_sessions',
    token,
    { address: owner, expiresAt: now + 1000, revoked: false },
    () => undefined,
  );
  const zero = { SUI: 0n, DEEP: 0n, DBUSDC: 0n };
  const saved = {
    owner,
    managerId: manager,
    available: { ...zero, SUI: 750_000_000n, DEEP: 10_000_000n },
    locked: zero,
    settled: zero,
  };
  const historical = {
    suiPriceE9: '2000000000',
    deepPriceE9: '50000000',
    suiAsOf: previousTrade,
    deepAsOf: previousTrade,
  };
  const loadPnlMarks = vi.fn(async () => ({
    marks: new Map<number, PnlMark>([
      [
        depositedAt,
        {
          suiPriceE9: '1000000000',
          deepPriceE9: null,
          suiAsOf: depositedAt - 86400000,
          deepAsOf: null,
        },
      ],
      [filledAt, historical],
      [now, historical],
    ]),
    mayBeTruncated: false,
  }));
  const app = buildApp({}, undefined, {
    store,
    now: () => now,
    loadPnlMarks,
    loadPnlFills: async () => ({
      fills: [
        {
          id: '1',
          digest: 'A'.repeat(44),
          market: 'DEEP_SUI',
          time: filledAt,
          side: 'buy',
          baseRaw: '10000000',
          quoteRaw: '250000000',
          feeRaw: '0',
          feeAsset: 'SUI',
        },
      ],
      mayBeTruncated: false,
    }),
    loadWalletActivity: async () => ({
      transactions: [
        {
          kind: 'manager-transfer',
          managerId: manager,
          time: depositedAt,
          digest: 'B'.repeat(44),
          checkpoint: 1,
          deltas: { SUI: '-1000000000' },
          gasSuiRaw: '0',
        },
      ],
      mayBeTruncated: false,
    }),
    loadManagerPortfolio: async () => saved,
    loadDeepSuiPortfolio: async () => saved,
  });
  try {
    const result = await app.inject({
      url: `/v1/portfolio/pnl?address=${owner}&manager=${manager}`,
      headers: { cookie: 'whaledex_wallet=' + token },
    });
    expect(result.statusCode).toBe(200);
    expect(loadPnlMarks).toHaveBeenCalledWith([filledAt, depositedAt, now]);
    expect(result.json()).toMatchObject({
      realized: null,
      unrealized: null,
      currentValue: null,
      estimate: {
        realized: 0.25,
        unrealized: 0.75,
        currentValue: 2,
        suiAsOf: previousTrade,
        usesTransferBasis: true,
      },
      coverage: { observedFills: 1 },
    });
  } finally {
    await app.close();
  }
});
it('returns exact provider token amounts and rejects invalid addresses without RPC', async () => {
  const wallet = {
    owner,
    network: 'testnet' as const,
    updatedAt: 10,
    balances: [
      { symbol: 'SUI' as const, coinType: '0x2::sui::SUI', decimals: 9, raw: '123456789123456789' },
    ],
  };
  const loadPortfolio = vi.fn(async () => wallet);
  const app = buildApp({}, undefined, { loadPortfolio, now: () => 10 });
  expect((await app.inject('/v1/portfolio?address=bad')).statusCode).toBe(400);
  expect(loadPortfolio).not.toHaveBeenCalled();
  expect((await app.inject(`/v1/portfolio?address=${owner}`)).json()).toEqual(wallet);
  await app.close();
});
it('reports provider failure and never invents balances', async () => {
  const app = buildApp({}, undefined, {
    loadPortfolio: async () => {
      throw new Error('secret provider');
    },
  });
  const result = await app.inject(`/v1/portfolio?address=${owner}`);
  expect(result.statusCode).toBe(503);
  expect(result.body).not.toContain('secret');
  await app.close();
});

it('serves public portfolio reads but stores snapshots only for a matching verified wallet', async () => {
  const owner = '0x' + 'a'.repeat(64);
  const token = 'b'.repeat(64);
  const store = createTestStore();
  const app = buildApp({}, undefined, {
    store,
    now: () => 10,
    loadPortfolio: async () => ({
      network: 'testnet' as const,
      owner,
      updatedAt: 10,
      balances: [
        { symbol: 'SUI' as const, coinType: '0x2::sui::SUI', decimals: 9, raw: '1000000000' },
      ],
    }),
    loadPortfolioPrices: async () => [{ symbol: 'SUI', price: 1, asOf: 10 }],
  });
  expect((await app.inject(`/v1/portfolio?address=${owner}`)).statusCode).toBe(200);
  expect(await store.get('portfolio_history', owner)).toBeNull();
  await store.update(
    'wallet_sessions',
    token,
    { address: owner, expiresAt: 100, revoked: false },
    () => undefined,
  );
  expect(
    (
      await app.inject({
        url: `/v1/portfolio?address=${owner}`,
        headers: { cookie: 'whaledex_wallet=' + token },
      })
    ).statusCode,
  ).toBe(200);
  expect(
    (await store.get<{ snapshots: unknown[] }>('portfolio_history', owner))?.snapshots,
  ).toHaveLength(1);
  await app.close();
});

it('serves account-scoped FIFO PnL only to the wallet session and persists deduplicated observed fills', async () => {
  const walletToken = 'c'.repeat(64);
  const manager = '0x' + 'd'.repeat(64);
  const store = createTestStore();
  await store.update(
    'wallet_sessions',
    walletToken,
    { address: owner, expiresAt: 1001, revoked: false },
    () => undefined,
  );
  const buy = {
    id: 'SUI_DBUSDC:buy',
    digest: 'A'.repeat(44),
    market: 'SUI_DBUSDC' as const,
    time: 1,
    side: 'buy' as const,
    baseRaw: '2000000000',
    quoteRaw: '20000000',
    feeRaw: '0',
    feeAsset: 'DBUSDC' as const,
  };
  const sell = {
    ...buy,
    id: 'SUI_DBUSDC:sell',
    side: 'sell' as const,
    time: 2,
    baseRaw: '1000000000',
    quoteRaw: '15000000',
  };
  const app = buildApp({}, undefined, {
    store,
    now: () => 1000,
    loadPnlFills: async () => ({ fills: [buy, sell], mayBeTruncated: false }),
    loadWalletActivity: async () => ({ transactions: [], mayBeTruncated: false }),
    loadManagerPortfolio: async () => ({
      owner,
      managerId: manager,
      available: { SUI: 1000000000n, DBUSDC: 5000000n, DEEP: 0n },
      locked: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
      settled: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    }),
    loadPortfolioPrices: async () => [{ symbol: 'SUI', price: 12, asOf: 1000 }],
  });
  const url = `/v1/portfolio/pnl?address=${owner}&manager=${manager}`;
  expect((await app.inject(url)).statusCode).toBe(401);
  const result = await app.inject({ url, headers: { cookie: 'whaledex_wallet=' + walletToken } });
  expect(result.statusCode).toBe(200);
  expect(result.json()).toMatchObject({
    owner,
    managerId: manager,
    scope: 'balance-manager:SUI_DBUSDC',
    realized: 5,
    unrealized: 2,
    currentValue: 17,
  });
  expect(
    (await store.get<{ fills: unknown[] }>('portfolio_pnl_ledger', owner + ':' + manager))?.fills,
  ).toHaveLength(2);
  await app.close();
});

it('combines pool balances for one manager without counting available funds twice', async () => {
  const store = createTestStore();
  const token = 'c'.repeat(64);
  const manager = '0x' + 'd'.repeat(64);
  await store.update(
    'wallet_sessions',
    token,
    { address: owner, expiresAt: 1001 },
    () => undefined,
  );
  const saved = {
    owner,
    managerId: manager,
    available: { SUI: 800_000_000n, DBUSDC: 8_000_000n, DEEP: 20_000_000n },
    locked: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
    settled: { SUI: 0n, DBUSDC: 0n, DEEP: 0n },
  };
  const common = { digest: 'A'.repeat(44), feeRaw: '0', feeAsset: 'DBUSDC' as const };
  const fills = [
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
  ] as const;
  const point = (suiPriceE9: string) => ({
    suiPriceE9,
    deepPriceE9: '50000000',
    suiAsOf: 1,
    deepAsOf: 1,
  });
  const app = buildApp({}, undefined, {
    store,
    now: () => 1000,
    loadPnlFills: async () => ({ fills: [...fills], mayBeTruncated: false }),
    loadWalletActivity: async () => ({ transactions: [], mayBeTruncated: false }),
    loadManagerPortfolio: async () => saved,
    loadDeepSuiPortfolio: async () => ({
      ...saved,
      locked: { ...saved.locked, DEEP: 10_000_000n },
    }),
    loadPnlMarks: async () => ({
      marks: new Map([
        [2, point('3000000000')],
        [3, point('4000000000')],
        [1000, point('4000000000')],
      ]),
      mayBeTruncated: false,
    }),
  });
  try {
    const result = await app.inject({
      url: `/v1/portfolio/pnl?address=${owner}&manager=${manager}`,
      headers: { cookie: 'whaledex_wallet=' + token },
    });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({
      scope: 'balance-manager:spot',
      currentValue: 12.7,
      realized: 1.1,
      unrealized: 1.6,
      realizedSeries: [
        { time: 2, value: 0.5 },
        { time: 3, value: 1.1 },
      ],
    });
  } finally {
    await app.close();
  }
});
