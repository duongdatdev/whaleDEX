import { testnetCoins, testnetPackageIds, testnetPools } from '@mysten/deepbook-v3';
import { expect, it, vi } from 'vitest';
import { createPortfolioWalletActivityReader } from './portfolio-wallet-activity.js';

const owner = '0x' + 'a'.repeat(64);
const manager = '0x' + 'b'.repeat(64);

it('separates exact wallet gas, swaps, and known manager cash flows', async () => {
  function node(
    digest: string,
    SUI: string,
    DBUSDC: string,
    module: string,
    method: string,
    objectId: string,
  ) {
    return {
      digest,
      sender: { address: owner },
      gasInput: { gasSponsor: { address: owner } },
      transactionJson: {
        kind: {
          programmableTransaction: {
            inputs: [{ objectId }],
            commands: [
              {
                moveCall: {
                  package: testnetPackageIds.DEEPBOOK_PACKAGE_ID,
                  module,
                  function: method,
                  arguments: [{ kind: 'INPUT', input: 0 }],
                },
              },
            ],
          },
        },
      },
      effects: {
        timestamp: '2026-12-09T12:00:00Z',
        status: 'SUCCESS',
        checkpoint: { sequenceNumber: 8 },
        gasEffects: {
          gasSummary: { computationCost: '15', storageCost: '12', storageRebate: '17' },
        },
        balanceChanges: {
          pageInfo: { hasNextPage: false },
          nodes: [
            { owner: { address: owner }, coinType: { repr: testnetCoins.SUI!.type }, amount: SUI },
            {
              owner: { address: owner },
              coinType: { repr: testnetCoins.DBUSDC!.type },
              amount: DBUSDC,
            },
          ],
        },
      },
    };
  }
  const verifiedSwap = node(
    'A'.repeat(44),
    '9007199254740983',
    '-1000000',
    'pool',
    'swap_exact_quote_for_base',
    testnetPools.SUI_DBUSDC!.address,
  );
  const withdrawal = node('B'.repeat(44), '999999990', '0', 'balance_manager', 'withdraw', manager);
  const unrelated = node('C'.repeat(44), '999999990', '0', 'balance_manager', 'withdraw', owner);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      data: {
        transactions: {
          pageInfo: { hasPreviousPage: true },
          nodes: [unrelated, withdrawal, verifiedSwap],
        },
      },
    }),
  );
  const data = await createPortfolioWalletActivityReader(fetcher)(owner, [manager]);
  expect(data.mayBeTruncated).toBe(true);
  expect(data.transactions).toMatchObject([
    { kind: 'swap', deltas: { SUI: '9007199254740993', DBUSDC: '-1000000' }, gasSuiRaw: '10' },
    {
      kind: 'manager-transfer',
      managerId: manager,
      deltas: { SUI: '1000000000' },
      gasSuiRaw: '10',
    },
    { kind: 'unclassified', deltas: { SUI: '1000000000' } },
  ]);
});
