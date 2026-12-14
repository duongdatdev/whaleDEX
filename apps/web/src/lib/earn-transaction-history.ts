export const EARN_TRANSACTION_STATUSES = [
  'awaiting-signature',
  'submitted',
  'confirmed',
  'failed',
  'rejected',
  'unknown',
  'superseded',
] as const;

export type EarnTransactionStatus = (typeof EARN_TRANSACTION_STATUSES)[number];
export type EarnTransactionRecord = {
  owner: string;
  digest?: string;
  operation: string;
  amount: string;
  status: EarnTransactionStatus;
  updatedAt?: number;
};

export function earnTransactionPrefix(owner: string) {
  return `whaledex:testnet:earn:${owner.toLowerCase()}`;
}

function earnTransactionKey(record: EarnTransactionRecord) {
  return `${earnTransactionPrefix(record.owner)}:${record.digest ?? 'pending'}`;
}

function isRecord(value: unknown, owner: string): value is EarnTransactionRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<EarnTransactionRecord>;
  return (
    record.owner?.toLowerCase() === owner.toLowerCase() &&
    typeof record.operation === 'string' &&
    typeof record.amount === 'string' &&
    EARN_TRANSACTION_STATUSES.includes(record.status as EarnTransactionStatus) &&
    (record.digest === undefined || /^[1-9A-HJ-NP-Za-km-z]{43,44}$/.test(record.digest))
  );
}

export function readEarnTransactions(storage: Storage, owner: string): EarnTransactionRecord[] {
  try {
    const result: EarnTransactionRecord[] = [];
    const prefix = `${earnTransactionPrefix(owner)}:`;
    for (let index = 0; index < storage.length; index += 1) {
      const itemKey = storage.key(index);
      if (!itemKey?.startsWith(prefix)) continue;
      try {
        const record: unknown = JSON.parse(storage.getItem(itemKey) ?? 'null');
        if (isRecord(record, owner)) result.push(record);
      } catch {
        // One malformed item does not hide the rest of the history.
      }
    }
    // Read the prior single-record key without removing it.
    try {
      const legacy: unknown = JSON.parse(storage.getItem(earnTransactionPrefix(owner)) ?? 'null');
      if (isRecord(legacy, owner)) result.push(legacy);
    } catch {
      // Keep migrated records available when the old key is malformed.
    }
    const byDigest = new Map<string, EarnTransactionRecord>();
    for (const record of result) {
      const id = record.digest ?? 'pending';
      const existing = byDigest.get(id);
      if (!existing || (record.updatedAt ?? 0) >= (existing.updatedAt ?? 0))
        byDigest.set(id, record);
    }
    return [...byDigest.values()].sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0));
  } catch {
    return [];
  }
}

function statusPriority(status: EarnTransactionStatus) {
  if (status === 'confirmed' || status === 'failed' || status === 'rejected') return 2;
  if (status === 'superseded') return 1;
  return 0;
}

export function saveEarnTransaction(storage: Storage, candidate: EarnTransactionRecord): boolean {
  try {
    const key = earnTransactionKey(candidate);
    const storedValue: unknown = JSON.parse(storage.getItem(key) ?? 'null');
    const stored = isRecord(storedValue, candidate.owner) ? storedValue : undefined;
    if (stored && statusPriority(stored.status) > statusPriority(candidate.status)) return true;
    const next = { ...candidate, updatedAt: Date.now() };
    storage.setItem(key, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
