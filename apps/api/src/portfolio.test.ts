import { expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';
const owner = '0x' + 'a'.repeat(64);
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
