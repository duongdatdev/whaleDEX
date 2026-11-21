import { it, expect } from 'vitest';
import { buildApp } from '../app.js';
const digest = 'A'.repeat(44),
  owner = '0x' + '1'.repeat(64);
it('distinguishes unavailable status from failure and rejects missing owners', async () => {
  const app = buildApp(
    {},
    { defaultNetwork: 'testnet' },
    {
      transactionReader: async () => {
        throw new Error('secret');
      },
    },
  );
  expect((await app.inject('/v1/transactions/' + digest)).statusCode).toBe(400);
  const r = await app.inject('/v1/transactions/' + digest + '?owner=' + owner);
  expect(r.statusCode).toBe(503);
  expect(r.json().status).toBe('unknown');
  expect(r.body).not.toContain('secret');
  await app.close();
});

import { createTransactionReader } from './routes.js';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
it('checks chain identity digest and sender before confirming and never submits', async () => {
  const client = {
    network: 'testnet',
    ledgerService: { getServiceInfo: async () => ({ response: { chain: 'testnet' } }) },
    core: {
      getTransaction: async () => ({
        $kind: 'Transaction',
        Transaction: { digest, transaction: { sender: owner } },
      }),
    },
  } as unknown as SuiGrpcClient;
  expect((await createTransactionReader(client)(owner, digest)).status).toBe('confirmed');
  await expect(createTransactionReader(client)('0x' + '2'.repeat(64), digest)).rejects.toThrow(
    'owner mismatch',
  );
  await expect(createTransactionReader(client)(owner, 'B'.repeat(44))).rejects.toThrow();
});
