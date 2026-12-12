import {
  readTransactionHistory,
  writeTransactionHistory,
  type TransactionHistoryRecord,
} from './transaction-history';

export type PredictIntent = {
  id: string;
  owner: string;
  action: 'deposit' | 'withdraw' | 'buy' | 'sell';
  status:
    | 'awaiting-signature'
    | 'submitted'
    | 'unknown'
    | 'confirmed'
    | 'failed'
    | 'rejected'
    | 'superseded';
  digest?: string;
  createdAt: number;
  [key: string]: unknown;
};

const INTENT_PREFIX = 'whaledex.predict.intent.v1:';

function intentKey(owner: string, id: string) {
  return `${INTENT_PREFIX}${owner.toLowerCase()}:${encodeURIComponent(id)}`;
}

function validIntent(value: unknown, owner: string): value is PredictIntent {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PredictIntent>;
  return (
    candidate.owner?.toLowerCase() === owner.toLowerCase() &&
    typeof candidate.id === 'string' &&
    typeof candidate.createdAt === 'number' &&
    ['deposit', 'withdraw', 'buy', 'sell'].includes(candidate.action ?? '') &&
    [
      'awaiting-signature',
      'submitted',
      'unknown',
      'confirmed',
      'failed',
      'rejected',
      'superseded',
    ].includes(candidate.status ?? '')
  );
}

export function readPredictIntents(storage: Storage, owner: string): PredictIntent[] {
  try {
    const intents: PredictIntent[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(`${INTENT_PREFIX}${owner.toLowerCase()}:`)) continue;
      try {
        const parsed: unknown = JSON.parse(storage.getItem(key) ?? 'null');
        if (validIntent(parsed, owner)) intents.push(parsed);
      } catch {
        // Skip one corrupt intent without hiding other wallet operations.
      }
    }
    return intents.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export function writePredictIntent(storage: Storage, intent: PredictIntent) {
  const current = readPredictIntents(storage, intent.owner);
  const previous = current.find((item) => item.id === intent.id);
  const priority = (status: PredictIntent['status']) =>
    ['confirmed', 'failed', 'rejected'].includes(status) ? 2 : status === 'superseded' ? 1 : 0;
  const next =
    previous && priority(previous.status) > priority(intent.status)
      ? previous
      : { ...previous, ...intent };
  try {
    storage.setItem(intentKey(intent.owner, intent.id), JSON.stringify(next));
    if (next.digest) {
      const record: TransactionHistoryRecord = {
        network: 'testnet',
        scope: 'predict',
        digest: next.digest,
        owner: next.owner,
        action: next.action,
        status: next.status === 'awaiting-signature' ? 'unknown' : next.status,
        updatedAt: Date.now(),
        intentId: next.id,
      };
      writeTransactionHistory(storage, readTransactionHistory(storage), record);
    }
    return true;
  } catch {
    return false;
  }
}

export function reservePredictIntent(storage: Storage, intent: PredictIntent) {
  const existing = readPredictIntents(storage, intent.owner);
  if (
    existing.some(
      (item) => !['confirmed', 'failed', 'rejected', 'superseded'].includes(item.status),
    )
  )
    return false;
  return writePredictIntent(storage, intent) ? true : null;
}

export function removePredictIntent(storage: Storage, owner: string, id: string) {
  try {
    storage.removeItem(intentKey(owner, id));
    return true;
  } catch {
    return false;
  }
}
