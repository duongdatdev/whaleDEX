import { beforeEach, expect, it } from 'vitest';
import { readEarnTransactions, saveEarnTransaction } from './earn-transaction-history';

const owner = `0x${'1'.repeat(64)}`;
const firstDigest = 'A'.repeat(44);
const secondDigest = 'B'.repeat(44);

function record(overrides: Partial<ReturnType<typeof createRecord>> = {}) {
  return createRecord(overrides);
}

function createRecord(
  overrides: Partial<{
    owner: string;
    digest?: string;
    operation: string;
    amount: string;
    status:
      | 'awaiting-signature'
      | 'submitted'
      | 'confirmed'
      | 'failed'
      | 'rejected'
      | 'unknown'
      | 'superseded';
    updatedAt?: number;
  }> = {},
) {
  return {
    owner,
    digest: firstDigest,
    operation: 'Cung cấp thanh khoản',
    amount: '2 SUI',
    status: 'unknown' as const,
    updatedAt: 1,
    ...overrides,
  };
}

beforeEach(() => localStorage.clear());

it('keeps a separate digest record for each Earn transaction', () => {
  saveEarnTransaction(localStorage, record());
  saveEarnTransaction(localStorage, record({ digest: secondDigest, status: 'submitted' }));
  expect(readEarnTransactions(localStorage, owner).map((item) => item.digest)).toEqual([
    firstDigest,
    secondDigest,
  ]);
});

it('imports the legacy no-digest record without removing it and allows the user to supersede it', () => {
  const legacy = record({ digest: undefined, status: 'awaiting-signature' });
  localStorage.setItem(`whaledex:testnet:earn:${owner}`, JSON.stringify(legacy));

  expect(readEarnTransactions(localStorage, owner)).toEqual([legacy]);
  const superseded = { ...legacy, status: 'superseded' as const, updatedAt: 2 };
  expect(saveEarnTransaction(localStorage, superseded)).toBe(true);
  expect(localStorage.getItem(`whaledex:testnet:earn:${owner}`)).toBe(JSON.stringify(legacy));
  expect(readEarnTransactions(localStorage, owner)[0]?.status).toBe('superseded');
});

it('does not downgrade a confirmed result from another tab', () => {
  saveEarnTransaction(localStorage, record({ status: 'confirmed', updatedAt: 10 }));
  saveEarnTransaction(localStorage, record({ status: 'unknown', updatedAt: 20 }));
  expect(readEarnTransactions(localStorage, owner)[0]?.status).toBe('confirmed');
});

it('retires a no-digest signature placeholder when the wallet later returns its digest', () => {
  const placeholder = record({ digest: undefined, status: 'awaiting-signature' });
  saveEarnTransaction(localStorage, placeholder);
  saveEarnTransaction(localStorage, { ...placeholder, status: 'superseded' });
  saveEarnTransaction(localStorage, { ...placeholder, digest: secondDigest, status: 'submitted' });

  expect(readEarnTransactions(localStorage, owner).map(({ status }) => status)).toEqual([
    'superseded',
    'submitted',
  ]);
});
