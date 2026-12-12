import { beforeEach, expect, it } from 'vitest';
import {
  readTransactionHistory,
  writeTransactionHistory,
  type TransactionHistoryRecord,
} from './transaction-history';

const ownerA = `0x${'1'.repeat(64)}`;
const ownerB = `0x${'2'.repeat(64)}`;
const digestA = 'A'.repeat(44);
const digestB = 'B'.repeat(44);

function record(overrides: Partial<TransactionHistoryRecord> = {}): TransactionHistoryRecord {
  return {
    network: 'testnet',
    digest: digestA,
    owner: ownerA,
    status: 'unknown',
    updatedAt: 1,
    ...overrides,
  };
}

beforeEach(() => localStorage.clear());

it('copies the legacy swap record once and keeps the old key intact', () => {
  const legacy = { digest: digestA, owner: ownerA, status: 'submitted' };
  localStorage.setItem('whaledex:testnet:last-swap', JSON.stringify(legacy));

  expect(readTransactionHistory(localStorage)).toEqual([
    expect.objectContaining({ network: 'testnet', ...legacy, status: 'unknown' }),
  ]);
  writeTransactionHistory(
    localStorage,
    readTransactionHistory(localStorage),
    record({ status: 'confirmed', updatedAt: 5 }),
  );
  expect(readTransactionHistory(localStorage)).toEqual([
    expect.objectContaining({ digest: digestA, status: 'confirmed' }),
  ]);
  expect(localStorage.getItem('whaledex:testnet:last-swap')).toBe(JSON.stringify(legacy));
});

it('does not let a delayed RPC failure downgrade a confirmed transaction', () => {
  writeTransactionHistory(localStorage, [], record({ status: 'confirmed', updatedAt: 20 }));
  writeTransactionHistory(
    localStorage,
    readTransactionHistory(localStorage),
    record({ status: 'unknown', updatedAt: 30 }),
  );
  expect(readTransactionHistory(localStorage)[0]?.status).toBe('confirmed');
});

it('stores independent wallet and digest records without replacing another tab record', () => {
  const first = record();
  const second = record({ owner: ownerB, digest: digestB, status: 'submitted', updatedAt: 2 });
  const staleTabSnapshot: TransactionHistoryRecord[] = [];
  writeTransactionHistory(localStorage, staleTabSnapshot, first);
  writeTransactionHistory(localStorage, staleTabSnapshot, second);

  expect(readTransactionHistory(localStorage).map(({ owner, digest }) => [owner, digest])).toEqual([
    [ownerA, digestA],
    [ownerB, digestB],
  ]);
});

it('accepts a later chain result for a superseded digest but ignores stale unknown results', () => {
  writeTransactionHistory(localStorage, [], record({ status: 'superseded', updatedAt: 2 }));
  writeTransactionHistory(
    localStorage,
    readTransactionHistory(localStorage),
    record({ status: 'unknown', updatedAt: 3 }),
  );
  expect(readTransactionHistory(localStorage)[0]?.status).toBe('superseded');
  writeTransactionHistory(
    localStorage,
    readTransactionHistory(localStorage),
    record({ status: 'confirmed', updatedAt: 1 }),
  );
  expect(readTransactionHistory(localStorage)[0]?.status).toBe('confirmed');
});

it('keeps independent product scopes for the same wallet and digest', () => {
  const trading = record({ status: 'unknown', updatedAt: 2 });
  const staking = record({ scope: 'staking', status: 'unknown', updatedAt: 3 });
  writeTransactionHistory(localStorage, [], trading);
  writeTransactionHistory(localStorage, [trading], staking);

  expect(readTransactionHistory(localStorage).map((item) => item.scope ?? 'trading')).toEqual([
    'trading',
    'staking',
  ]);
});

it('ignores a legacy record after it has already been copied, including on repeated reads', () => {
  localStorage.setItem(
    'whaledex:testnet:last-swap',
    JSON.stringify({ digest: digestA, owner: ownerA, status: 'submitted' }),
  );
  readTransactionHistory(localStorage);
  writeTransactionHistory(
    localStorage,
    readTransactionHistory(localStorage),
    record({ status: 'superseded', updatedAt: 2 }),
  );
  readTransactionHistory(localStorage);
  expect(readTransactionHistory(localStorage)[0]?.status).toBe('superseded');
});
