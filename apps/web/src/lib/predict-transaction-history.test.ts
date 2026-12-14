import { beforeEach, expect, it } from 'vitest';
import {
  reservePredictIntent,
  readPredictIntents,
  removePredictIntent,
  writePredictIntent,
} from './predict-transaction-history';
import { readTransactionHistory } from './transaction-history';

const owner = `0x${'1'.repeat(64)}`;
const digest = 'A'.repeat(44);

beforeEach(() => localStorage.clear());

it('keeps a pre-sign intent isolated by wallet and restores its no-digest warning', () => {
  const intent = {
    id: 'operation-1',
    owner,
    action: 'buy' as const,
    status: 'unknown' as const,
    createdAt: 1,
    order: { marketId: 'market-1' },
  };
  writePredictIntent(localStorage, intent);

  expect(readPredictIntents(localStorage, owner)).toEqual([intent]);
  expect(readPredictIntents(localStorage, `0x${'2'.repeat(64)}`)).toEqual([]);
});

it('persists a digest in the Predict history scope and removes only its pending intent', () => {
  const intent = {
    id: 'operation-2',
    owner,
    action: 'withdraw' as const,
    status: 'submitted' as const,
    digest,
    createdAt: 2,
  };
  writePredictIntent(localStorage, intent);
  expect(readTransactionHistory(localStorage)).toEqual([
    expect.objectContaining({ scope: 'predict', owner, digest, status: 'submitted' }),
  ]);
  removePredictIntent(localStorage, owner, intent.id);
  expect(readPredictIntents(localStorage, owner)).toEqual([]);
  expect(readTransactionHistory(localStorage)).toHaveLength(1);
});

it('does not erase an intent created by a different wallet', () => {
  const a = { id: 'a', owner, action: 'buy' as const, status: 'unknown' as const, createdAt: 1 };
  const other = `0x${'2'.repeat(64)}`;
  const b = { ...a, id: 'b', owner: other };
  writePredictIntent(localStorage, a);
  writePredictIntent(localStorage, b);
  removePredictIntent(localStorage, owner, a.id);
  expect(readPredictIntents(localStorage, other)).toEqual([b]);
});

it('allows a new operation only after an explicit superseded choice and retains the old digest', () => {
  const old = {
    id: 'old',
    owner,
    action: 'withdraw' as const,
    status: 'superseded' as const,
    digest,
    createdAt: 1,
  };
  writePredictIntent(localStorage, old);
  const next = { ...old, id: 'new', digest: undefined, status: 'awaiting-signature' as const };
  expect(reservePredictIntent(localStorage, next)).toBe(true);
  expect(readPredictIntents(localStorage, owner)).toEqual([old, next]);
  expect(readTransactionHistory(localStorage)).toEqual([
    expect.objectContaining({ scope: 'predict', digest, status: 'superseded' }),
  ]);
});
