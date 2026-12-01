import { expect, it } from 'vitest';
import { buildApp } from './app.js';
it('serves labelled fixture categories and detail charts without external providers', async () => {
  const app = buildApp();
  const list = (await app.inject('/v1/demo/outcomes?category=DeFi')).json();
  expect(list.mode).toBe('sandbox');
  expect(list.markets.map((market: { id: string }) => market.id)).toEqual(['volume']);
  expect((await app.inject('/v1/demo/outcomes/price')).json().chances).toHaveLength(7);
  expect((await app.inject('/v1/demo/outcomes/missing')).statusCode).toBe(404);
  await app.close();
});
