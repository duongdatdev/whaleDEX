import { expect, it, vi } from 'vitest';
import { readWalletBalances } from './chain.js';
import type { SuiGrpcClient } from '@mysten/sui/grpc';
import { testnetPackageIds } from '@mysten/deepbook-v3';
it('reads only allowlisted coins and preserves integer precision', async () => {
  const getBalance = vi.fn().mockResolvedValue({ balance: { balance: '9007199254740993' } });
  const client = {
    network: 'testnet',
    ledgerService: { getServiceInfo: async () => ({ response: { chain: 'testnet' } }) },
    movePackageService: {
      getPackage: async () => ({
        response: {
          package: { storageId: testnetPackageIds.DEEPBOOK_PACKAGE_ID, originalId: '0x1' },
        },
      }),
    },
    core: { getBalance },
  } as unknown as SuiGrpcClient;
  const result = await readWalletBalances(client, '0x' + '1'.repeat(64));
  expect(result.balances.map((b) => b.symbol)).toEqual([
    'SUI',
    'DBUSDC',
    'DEEP',
    'DBUSDT',
    'WAL',
    'DBTC',
  ]);
  expect(result.balances.every((b) => b.raw === '9007199254740993')).toBe(true);
  expect(getBalance).toHaveBeenCalledTimes(6);
  getBalance.mockResolvedValue({ balance: { balance: '1.5' } });
  await expect(readWalletBalances(client, '0x' + '1'.repeat(64))).rejects.toThrow(
    'Invalid balance',
  );
});
