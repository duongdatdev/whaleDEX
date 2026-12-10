import { it, expect, vi } from 'vitest';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { bcs } from '@mysten/sui/bcs';
import { testnetCoins, testnetPackageIds, testnetPools } from '@mysten/deepbook-v3';
import { verifyBalanceManager, readBalanceManagerPortfolio } from './chain.js';
const owner = '0x' + '1'.repeat(64),
  manager = '0x' + '2'.repeat(64),
  original = '0x' + '3'.repeat(64);
function fixture() {
  const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://example.com' });
  vi.spyOn(client.ledgerService, 'getServiceInfo').mockResolvedValue({
    response: { chain: 'testnet' },
  } as never);
  vi.spyOn(client.movePackageService, 'getPackage').mockResolvedValue({
    response: {
      package: { storageId: testnetPackageIds.DEEPBOOK_PACKAGE_ID, originalId: original },
    },
  } as never);
  vi.spyOn(client.core, 'getObject').mockResolvedValue({
    object: { type: original + '::balance_manager::BalanceManager', owner: { $kind: 'Shared' } },
  } as never);
  vi.spyOn(client.core, 'simulateTransaction').mockResolvedValue({
    $kind: 'Transaction',
    commandResults: [{ returnValues: [{ bcs: bcs.Address.serialize(owner).toBytes() }] }],
  } as never);
  return client;
}
it('fails closed on wrong chain package object type shared state or Move owner', async () => {
  const client = fixture();
  await expect(verifyBalanceManager(client, owner, manager)).resolves.toMatchObject({
    owner,
    id: manager,
  });
  vi.mocked(client.ledgerService.getServiceInfo).mockResolvedValueOnce({
    response: { chain: 'mainnet' },
  } as never);
  await expect(verifyBalanceManager(client, owner, manager)).rejects.toThrow();
  vi.mocked(client.movePackageService.getPackage).mockResolvedValueOnce({
    response: { package: { storageId: '0x1', originalId: original } },
  } as never);
  await expect(verifyBalanceManager(client, owner, manager)).rejects.toThrow();
  vi.mocked(client.core.getObject).mockResolvedValueOnce({
    object: { type: original + '::other::BalanceManager', owner: { $kind: 'Shared' } },
  } as never);
  await expect(verifyBalanceManager(client, owner, manager)).rejects.toThrow();
  vi.mocked(client.core.getObject).mockResolvedValueOnce({
    object: {
      type: original + '::balance_manager::BalanceManager',
      owner: { $kind: 'AddressOwner' },
    },
  } as never);
  await expect(verifyBalanceManager(client, owner, manager)).rejects.toThrow();
  vi.mocked(client.core.simulateTransaction).mockResolvedValueOnce({
    $kind: 'Transaction',
    commandResults: [{ returnValues: [{ bcs: bcs.Address.serialize(manager).toBytes() }] }],
  } as never);
  await expect(verifyBalanceManager(client, owner, manager)).rejects.toThrow();
});
it.each([
  ['SUI_DBUSDC', 'SUI', 'DBUSDC'],
  ['DEEP_SUI', 'DEEP', 'SUI'],
] as const)('reads available balances and empty settlement for %s', async (market, base, quote) => {
  const client = fixture();
  const getPoolIdByAssets = vi.fn(async () => testnetPools[market]!.address);
  const accountExists = vi.fn(async () => false);
  vi.spyOn(client, '$extend').mockReturnValue({
    deepbook: {
      getPoolIdByAssets,
      accountExists,
      balanceManager: { owner: () => () => {}, checkManagerBalance: () => () => {} },
    },
  } as never);
  vi.mocked(client.core.simulateTransaction)
    .mockResolvedValueOnce({
      $kind: 'Transaction',
      commandResults: [{ returnValues: [{ bcs: bcs.Address.serialize(owner).toBytes() }] }],
    } as never)
    .mockResolvedValueOnce({
      $kind: 'Transaction',
      commandResults: [1n, 2n, 3n, 4n, 5n, 6n].map((n) => ({
        returnValues: [{ bcs: bcs.U64.serialize(n).toBytes() }],
      })),
    } as never);
  const result = await readBalanceManagerPortfolio(client, owner, manager, market);
  expect(getPoolIdByAssets).toHaveBeenCalledWith(
    testnetCoins[base]!.type,
    testnetCoins[quote]!.type,
  );
  expect(accountExists).toHaveBeenCalledWith(market, expect.any(String));
  expect(result.exists).toBe(false);
  expect(result.available).toEqual({
    SUI: 1n,
    DBUSDC: 2n,
    DEEP: 3n,
    DBUSDT: 4n,
    WAL: 5n,
    DBTC: 6n,
  });
  expect(result.locked).toEqual({ SUI: 0n, DBUSDC: 0n, DEEP: 0n, DBUSDT: 0n, WAL: 0n, DBTC: 0n });
  expect(result.settled).toEqual({ SUI: 0n, DBUSDC: 0n, DEEP: 0n, DBUSDT: 0n, WAL: 0n, DBTC: 0n });
});
