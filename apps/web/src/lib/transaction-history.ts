export type TransactionStatus =
  | 'awaiting-signature'
  | 'submitted'
  | 'confirmed'
  | 'failed'
  | 'rejected'
  | 'unknown'
  | 'superseded';

export type TransactionHistoryRecord = {
  network: string;
  scope?: string;
  digest: string;
  owner: string;
  action?: string;
  status: TransactionStatus;
  updatedAt: number;
  [key: string]: unknown;
};

const RECORD_PREFIX = 'whaledex:transaction:v2:';
const LEGACY_SWAP_KEY = 'whaledex:testnet:last-swap';
const digestPattern = /^[1-9A-HJ-NP-Za-km-z]{43,44}$/;
const ownerPattern = /^0x[0-9a-f]{64}$/i;
function statusPriority(status: TransactionStatus) {
  if (status === 'confirmed' || status === 'failed' || status === 'rejected') return 2;
  if (status === 'superseded') return 1;
  return 0;
}
const statuses = new Set<TransactionStatus>([
  'awaiting-signature',
  'submitted',
  'confirmed',
  'failed',
  'rejected',
  'unknown',
  'superseded',
]);

function validRecord(value: unknown): value is TransactionHistoryRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<TransactionHistoryRecord>;
  return (
    typeof record.network === 'string' &&
    record.network.length > 0 &&
    (record.scope === undefined || typeof record.scope === 'string') &&
    digestPattern.test(record.digest ?? '') &&
    ownerPattern.test(record.owner ?? '') &&
    statuses.has(record.status as TransactionStatus)
  );
}

function key(record: TransactionHistoryRecord) {
  return `${RECORD_PREFIX}${encodeURIComponent(record.network)}:${encodeURIComponent(record.scope ?? 'trading')}:${record.owner.toLowerCase()}:${record.digest}`;
}

function merge(
  current: TransactionHistoryRecord | undefined,
  candidate: TransactionHistoryRecord,
): TransactionHistoryRecord {
  if (!current) return candidate;
  if (statusPriority(current.status) > statusPriority(candidate.status)) return current;
  if (statusPriority(candidate.status) > statusPriority(current.status)) return candidate;
  return candidate.updatedAt >= current.updatedAt ? { ...current, ...candidate } : current;
}

function readOne(storage: Storage, record: TransactionHistoryRecord): TransactionHistoryRecord {
  try {
    const current: unknown = JSON.parse(storage.getItem(key(record)) ?? 'null');
    if (validRecord(current)) return merge(current, record);
  } catch {
    // The in-memory candidate remains available if storage is blocked or corrupt.
  }
  return record;
}

function migrateLegacy(storage: Storage): TransactionHistoryRecord | undefined {
  try {
    const legacy: unknown = JSON.parse(storage.getItem(LEGACY_SWAP_KEY) ?? 'null');
    if (
      !legacy ||
      typeof legacy !== 'object' ||
      !digestPattern.test((legacy as { digest?: string }).digest ?? '') ||
      !ownerPattern.test((legacy as { owner?: string }).owner ?? '')
    )
      return;
    const value = legacy as Record<string, unknown>;
    const record: TransactionHistoryRecord = {
      ...value,
      network: 'testnet',
      scope: typeof value.scope === 'string' ? value.scope : 'trading',
      digest: value.digest as string,
      owner: value.owner as string,
      status: statuses.has(value.status as TransactionStatus)
        ? (value.status as TransactionStatus)
        : 'unknown',
      updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : 0,
    };
    if (record.status === 'awaiting-signature' || record.status === 'submitted')
      record.status = 'unknown';
    // Keep legacy data unchanged for rollback and manual inspection.
    if (storage.getItem(key(record)) === null) storage.setItem(key(record), JSON.stringify(record));
    return record;
  } catch {
    return;
  }
}

export function readTransactionHistory(storage: Storage): TransactionHistoryRecord[] {
  const records = new Map<string, TransactionHistoryRecord>();
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const itemKey = storage.key(index);
      if (!itemKey?.startsWith(RECORD_PREFIX)) continue;
      try {
        const value: unknown = JSON.parse(storage.getItem(itemKey) ?? 'null');
        if (validRecord(value)) records.set(key(value), merge(records.get(key(value)), value));
      } catch {
        // Ignore one damaged record without hiding the rest of the user's history.
      }
    }
    const legacy = migrateLegacy(storage);
    if (legacy) records.set(key(legacy), merge(records.get(key(legacy)), legacy));
  } catch {
    // Storage may be disabled. Callers can still keep a live transaction in component state.
  }
  return [...records.values()].sort((a, b) => a.updatedAt - b.updatedAt);
}

export function writeTransactionHistory(
  storage: Storage,
  records: TransactionHistoryRecord[],
  candidate: TransactionHistoryRecord,
): TransactionHistoryRecord[] {
  const current = records.find((record) => key(record) === key(candidate));
  const next = merge(current, candidate);
  const stored = readOne(storage, next);
  storage.setItem(key(stored), JSON.stringify(stored));
  return records.some((record) => key(record) === key(stored))
    ? records.map((record) => (key(record) === key(stored) ? stored : record))
    : [...records, stored].sort((a, b) => a.updatedAt - b.updatedAt);
}

export function isFinalTransactionStatus(status: TransactionStatus) {
  return status === 'confirmed' || status === 'failed' || status === 'rejected';
}
