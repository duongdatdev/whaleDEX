import { expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
const owner = '0x' + '1'.repeat(64);
it('validates owners and hides upstream failures', async () => {
  const reader = {
    managers: vi.fn().mockRejectedValue(new Error('secret-provider')),
    verify: vi.fn(),
  };
  const app = buildApp({}, { defaultNetwork: 'testnet' }, { accountReader: reader });
  expect((await app.inject('/v1/accounts/no/managers')).statusCode).toBe(400);
  const response = await app.inject('/v1/accounts/' + owner + '/managers');
  expect(response.statusCode).toBe(503);
  expect(response.body).not.toContain('secret-provider');
  await app.close();
});
it('returns verified manager metadata', async () => {
  const manager = { id: owner, owner, network: 'testnet' as const, packageOriginalId: owner };
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    { accountReader: { managers: async () => [manager], verify: async () => manager } },
  );
  const response = await app.inject('/v1/accounts/' + owner + '/managers');
  expect(response.json().managers).toEqual([manager]);
  expect(response.headers['cache-control']).toBe('no-store');
  await app.close();
});

it('serializes available locked and settled amounts without rounding', async () => {
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      accountReader: {
        managers: async () => [],
        verify: async () => {
          throw new Error();
        },
        portfolio: async () => ({
          owner,
          managerId: owner,
          updatedAt: 1,
          available: { SUI: 9007199254740993n, DBUSDC: 0n, DEEP: 0n },
          locked: { SUI: 2n, DBUSDC: 3n, DEEP: 4n },
          settled: { SUI: 5n, DBUSDC: 6n, DEEP: 7n },
        }),
      },
    },
  );
  const response = await app.inject('/v1/accounts/' + owner + '/managers/' + owner + '/balances');
  expect(response.statusCode).toBe(200);
  expect(response.json().available.SUI).toBe('9007199254740993');
  expect(response.json().locked.SUI).toBe('2');
  expect(response.json().settled.SUI).toBe('5');
  await app.close();
});

it('refreshes open orders from the source on every request', async () => {
  const openOrders = vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline'));
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      accountReader: {
        managers: async () => [],
        verify: async () => {
          throw new Error();
        },
        openOrders,
      },
    },
  );
  const path = '/v1/accounts/' + owner + '/managers/' + owner + '/orders';
  expect((await app.inject(path)).json().orders).toEqual([]);
  expect((await app.inject(path)).statusCode).toBe(503);
  expect(openOrders).toHaveBeenCalledTimes(2);
  await app.close();
});
