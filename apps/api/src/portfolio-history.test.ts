import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';

it('stores only observed historical valuations, discloses gaps and keeps missing prices null', async () => {
  let time = 86400000;
  const owner = '0x' + 'a'.repeat(64);
  const store = createTestStore();
  const walletToken = 'b'.repeat(64);
  await store.update(
    'wallet_sessions',
    walletToken,
    {
      address: owner,
      expiresAt: Number.MAX_SAFE_INTEGER,
      revoked: false,
    },
    () => undefined,
  );
  const dependencies = {
    store,
    now: () => time,
    loadPortfolio: async () => ({
      network: 'testnet' as const,
      owner,
      updatedAt: time,
      balances: [
        { symbol: 'SUI' as const, coinType: '0x2::sui::SUI', decimals: 9, raw: '2000000000' },
      ],
    }),
    loadPortfolioPrices: async () =>
      time === 86400000 ? [{ symbol: 'SUI', price: 2, asOf: time }] : [],
  };
  const app = buildApp({}, undefined, dependencies);
  const walletHeaders = { cookie: 'whaledex_wallet=' + walletToken };
  await app.inject({ url: `/v1/portfolio?address=${owner}`, headers: walletHeaders });
  time += 86400000;
  await app.inject({ url: `/v1/portfolio?address=${owner}`, headers: walletHeaders });
  await app.close();
  const restarted = buildApp({}, undefined, dependencies);
  expect((await restarted.inject(`/v1/portfolio/history?address=${owner}&days=7`)).statusCode).toBe(
    401,
  );
  expect(
    (
      await restarted.inject({
        url: `/v1/portfolio/history?address=${'0x' + 'c'.repeat(64)}&days=7`,
        headers: { cookie: 'whaledex_wallet=' + walletToken },
      })
    ).statusCode,
  ).toBe(401);
  const history = (
    await restarted.inject({
      url: `/v1/portfolio/history?address=${owner}&days=7`,
      headers: { cookie: 'whaledex_wallet=' + walletToken },
    })
  ).json();
  expect(history.recordedDays).toBe(2);
  expect(history.complete).toBe(false);
  expect(history.pnl).toBeNull();
  expect(history.snapshots[0].value).toBe(4);
  expect(history.snapshots[1]).toMatchObject({ value: null, missingPrices: ['SUI'] });
  await restarted.close();
});
