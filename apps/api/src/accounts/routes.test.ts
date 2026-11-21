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
