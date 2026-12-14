import type { StorageState } from '@whaledex/shared/storage-status';
import {
  createDatabase,
  createDocumentStore,
  migrate,
  pruneExpiredDocuments,
  type DocumentStore,
  type ExpiredDocumentCleanupOptions,
} from './db.js';

type StorageError = Error & { statusCode: number; code: string };

function storageUnavailable(status: StorageState): StorageError {
  return Object.assign(new Error(`DATABASE_${status.toUpperCase()}`), {
    statusCode: 503,
    code: 'DATABASE_UNAVAILABLE',
  });
}

function isPostgresError(error: unknown) {
  if ((error as { statusCode?: unknown } | null)?.statusCode !== undefined) return false;
  const code = (error as { code?: unknown } | null)?.code;
  return (
    typeof code === 'string' &&
    (/^[0-9A-Z]{5}$/.test(code) ||
      ['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT'].includes(code))
  );
}

export function createStorageRuntime(
  connectionString: string | undefined,
  {
    retryMs = 1000,
    maxRetryMs = 30000,
    pollMs = 10000,
    onError = () => undefined,
  }: {
    retryMs?: number;
    maxRetryMs?: number;
    pollMs?: number;
    onError?: (error: unknown) => void;
  } = {},
) {
  const storage = connectionString
    ? createDatabase(connectionString, () => setStatus('unavailable'))
    : undefined;
  let status: StorageState = connectionString ? 'connecting' : 'not_configured';
  let stopped = false;
  let started = false;
  let delay = retryMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void> | undefined;

  function setStatus(next: StorageState) {
    status = next;
  }

  async function check() {
    if (!storage || stopped) return;
    active = (async () => {
      try {
        await storage.database.query('SELECT 1');
      } catch (error) {
        setStatus('unavailable');
        onError(error);
        return;
      }
      try {
        if (status !== 'ready') await migrate(storage.database);
        setStatus('ready');
        delay = retryMs;
      } catch (error) {
        setStatus('migration_failed');
        onError(error);
      }
    })();
    await active;
    if (stopped) return;
    const nextDelay = status === 'ready' ? pollMs : delay;
    if (status !== 'ready') delay = Math.min(maxRetryMs, Math.max(retryMs, delay * 2));
    timer = setTimeout(() => void check(), nextDelay);
    timer.unref?.();
  }

  const documentStore: DocumentStore = {
    async get<T>(namespace: string, id: string) {
      if (status !== 'ready' || !storage) throw storageUnavailable(status);
      try {
        return await createDocumentStore(storage.database).get<T>(namespace, id);
      } catch (error) {
        if (isPostgresError(error)) {
          setStatus('unavailable');
          throw storageUnavailable(status);
        }
        throw error;
      }
    },
    async getMany<T>(
      namespace: string,
      ids: string[],
      options?: { alertsNeedingWorkBefore?: number },
    ) {
      if (status !== 'ready' || !storage) throw storageUnavailable(status);
      try {
        return await createDocumentStore(storage.database).getMany!<T>(namespace, ids, options);
      } catch (error) {
        if (isPostgresError(error)) {
          setStatus('unavailable');
          throw storageUnavailable(status);
        }
        throw error;
      }
    },
    async update<T, R>(namespace: string, id: string, initial: T, mutate: (state: T) => R) {
      if (status !== 'ready' || !storage) throw storageUnavailable(status);
      try {
        return await createDocumentStore(storage.database).update(namespace, id, initial, mutate);
      } catch (error) {
        if (isPostgresError(error)) {
          setStatus('unavailable');
          throw storageUnavailable(status);
        }
        throw error;
      }
    },
    async updateMany(operations) {
      if (status !== 'ready' || !storage) throw storageUnavailable(status);
      try {
        return await createDocumentStore(storage.database).updateMany!(operations);
      } catch (error) {
        if (isPostgresError(error)) {
          setStatus('unavailable');
          throw storageUnavailable(status);
        }
        throw error;
      }
    },
  };

  return {
    documentStore,
    get status() {
      return status;
    },
    start() {
      if (started) return active ?? Promise.resolve();
      started = true;
      return check();
    },
    async cleanupExpiredDocuments(options: ExpiredDocumentCleanupOptions) {
      if (status !== 'ready' || !storage) throw storageUnavailable(status);
      try {
        return await pruneExpiredDocuments(storage.database, options);
      } catch (error) {
        if (isPostgresError(error)) {
          setStatus('unavailable');
          throw storageUnavailable(status);
        }
        throw error;
      }
    },
    async close() {
      stopped = true;
      clearTimeout(timer);
      await active;
      await storage?.close();
    },
  };
}
