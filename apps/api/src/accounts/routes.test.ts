import { expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import Fastify from 'fastify';
import { registerAccountRoutes } from './routes.js';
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
          exists: true,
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

it('routes both order and fill history through the selected allowlisted pool', async () => {
  const manager = { id: owner, owner, network: 'testnet' as const, packageOriginalId: owner };
  const history = vi.fn().mockResolvedValue([]);
  const openOrders = vi.fn().mockResolvedValue([]);
  const app = Fastify();
  registerAccountRoutes(
    app,
    {
      managers: async () => [manager],
      verify: async () => manager,
      openOrders,
    },
    history,
  );
  const path = '/v1/accounts/' + owner + '/managers/' + manager.id;
  try {
    expect((await app.inject(path + '/history?market=DEEP_SUI')).statusCode).toBe(200);
    expect((await app.inject(path + '/fills?market=DEEP_SUI&page=2')).statusCode).toBe(200);
    expect((await app.inject(path + '/orders?market=DEEP_SUI')).statusCode).toBe(200);
    expect((await app.inject(path + '/orders?market=SUI_USDC')).statusCode).toBe(400);
    expect(openOrders).toHaveBeenCalledExactlyOnceWith(owner, manager.id, 'DEEP_SUI');
    expect(history.mock.calls).toEqual([
      [manager.id, 'orders', 'DEEP_SUI'],
      [manager.id, 'maker', 'DEEP_SUI'],
      [manager.id, 'taker', 'DEEP_SUI'],
    ]);
  } finally {
    await app.close();
  }
});

import { ManagerOwnershipError } from './chain.js';
it('reports a confirmed manager ownership mismatch as forbidden rather than unavailable', async () => {
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      accountReader: {
        managers: async () => [],
        verify: async () => {
          throw new ManagerOwnershipError('wrong owner');
        },
      },
    },
  );
  const response = await app.inject('/v1/accounts/' + owner + '/managers/' + owner);
  expect(response.statusCode).toBe(403);
  expect(response.json().code).toBe('MANAGER_NOT_OWNED');
  await app.close();
});

it('returns forbidden for confirmed manager ownership mismatches across account reads', async () => {
  const failure = async () => {
    throw new ManagerOwnershipError('private detail');
  };
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      accountReader: {
        managers: async () => [],
        verify: failure,
        openOrders: failure,
        portfolio: failure,
      },
    },
  );
  const paths = [
    '/v1/accounts/' + owner + '/managers/' + owner,
    '/v1/accounts/' + owner + '/managers/' + owner + '/history',
    '/v1/accounts/' + owner + '/managers/' + owner + '/orders',
    '/v1/accounts/' + owner + '/managers/' + owner + '/balances',
  ];
  for (const path of paths) {
    const response = await app.inject(path);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ code: 'MANAGER_NOT_OWNED' });
    expect(response.body).not.toContain('private detail');
  }
  await app.close();
});
