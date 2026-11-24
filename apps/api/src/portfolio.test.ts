import { expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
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
