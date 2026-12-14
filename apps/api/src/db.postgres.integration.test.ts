import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  createDocumentStore,
  expiringDocumentNamespaces,
  migrate,
  migrations,
  pruneExpiredDocuments,
} from './db.js';
import { createStorageRuntime } from './storage-runtime.js';

const connectionString = process.env.TEST_DATABASE_URL;
const integration = connectionString ? describe : describe.skip;

integration('PostgreSQL integration', () => {
  const schema = `whaledex_test_${process.pid}_${Date.now()}`;
  const adminPool = new pg.Pool({ connectionString });
  let scopedDatabase: ReturnType<typeof createDatabase>;

  beforeAll(async () => {
    await adminPool.query(`CREATE SCHEMA ${schema}`);
    const scopedUrl = new URL(connectionString!);
    scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
    scopedDatabase = createDatabase(scopedUrl.toString());
  });

  afterAll(async () => {
    await scopedDatabase?.close();
    await adminPool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await adminPool.end();
  });

  it('applies migrations once, including when processes migrate concurrently', async () => {
    const { database } = scopedDatabase;

    await Promise.all([migrate(database), migrate(database), migrate(database)]);
    await migrate(database);

    const applied = await database.query<{ id: string }>(
      'SELECT id FROM service_migrations ORDER BY id',
    );
    expect(applied.rows.map(({ id }) => id)).toEqual(migrations.map(({ id }) => id));
    const table = await database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM information_schema.tables
      WHERE table_schema = current_schema() AND table_name = 'service_documents'`,
    );
    expect(table.rows[0]?.count).toBe('1');
  });

  it('serializes concurrent document updates across database connections', async () => {
    const store = createDocumentStore(scopedDatabase.database);
    const updates = Array.from({ length: 40 }, () =>
      store.update('integration', 'counter', { count: 0 }, (state) => ++state.count),
    );

    await Promise.all(updates);
    expect(await store.get<{ count: number }>('integration', 'counter')).toEqual({ count: 40 });
  });

  it('rolls back migration DDL and transactional writes after errors', async () => {
    const rollbackSchema = `${schema}_rollback`;
    await adminPool.query(`CREATE SCHEMA ${rollbackSchema}`);
    const rollbackUrl = new URL(connectionString!);
    rollbackUrl.searchParams.set('options', `-c search_path=${rollbackSchema}`);
    const rollbackStorage = createDatabase(rollbackUrl.toString());
    try {
      const { database } = rollbackStorage;
      await expect(
        migrate(database, [
          ...migrations,
          {
            id: '999_failing_migration',
            sql: 'CREATE TABLE rollback_probe (id integer); INVALID SQL',
          },
        ]),
      ).rejects.toThrow();

      const migrationTable = await database.query<{ exists: boolean }>(
        `SELECT to_regclass(format('%I.%I', current_schema(), 'service_migrations')) IS NOT NULL AS exists`,
      );
      expect(migrationTable.rows[0]?.exists).toBe(false);

      await migrate(database);
      await expect(
        database.transaction(async (transaction) => {
          await transaction.query(
            'INSERT INTO service_documents (namespace, id, state) VALUES ($1, $2, $3)',
            ['integration', 'rollback', JSON.stringify({ value: 1 })],
          );
          throw new Error('force rollback');
        }),
      ).rejects.toThrow('force rollback');
      expect(await createDocumentStore(database).get('integration', 'rollback')).toBeNull();
    } finally {
      await rollbackStorage.close();
      await adminPool.query(`DROP SCHEMA IF EXISTS ${rollbackSchema} CASCADE`);
    }
  });

  it('recovers the storage gate after an established connection is lost', async () => {
    const applicationName = `whaledex_runtime_${process.pid}_${Date.now()}`;
    const runtimeUrl = new URL(connectionString!);
    runtimeUrl.searchParams.set('options', `-c search_path=${schema}`);
    runtimeUrl.searchParams.set('application_name', applicationName);
    const runtime = createStorageRuntime(runtimeUrl.toString(), {
      pollMs: 50,
      retryMs: 25,
      maxRetryMs: 100,
    });
    const waitFor = async (expected: 'ready' | 'unavailable') => {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (runtime.status === expected) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error(`Storage did not become ${expected}`);
    };

    try {
      await runtime.start();
      await waitFor('ready');
      await runtime.documentStore.update('runtime', 'recovered', { ready: false }, (state) => {
        state.ready = true;
      });
      await adminPool.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
        WHERE application_name = $1 AND pid <> pg_backend_pid()`,
        [applicationName],
      );
      await waitFor('unavailable');
      await waitFor('ready');
      expect(await runtime.documentStore.get('runtime', 'recovered')).toEqual({ ready: true });
    } finally {
      await runtime.close();
    }
  });

  it('previews then deletes only known expired documents in bounded batches', async () => {
    const { database } = scopedDatabase;
    const store = createDocumentStore(database);
    const now = 100_000;
    for (const namespace of expiringDocumentNamespaces) {
      const expiredId = `expired-${namespace}`;
      const activeId = `active-${namespace}`;
      await store.update(namespace, expiredId, { expiresAt: now - 1 }, () => undefined);
      await store.update(namespace, activeId, { expiresAt: now + 1 }, () => undefined);
      await store.update(namespace, `legacy-${namespace}`, { legacy: true }, () => undefined);
    }
    await store.update(
      'alert_registry',
      'sessions',
      { ids: ['expired-demo_sessions', 'active-demo_sessions', 'legacy-demo_sessions', 'orphan'] },
      () => undefined,
    );
    await store.update(
      'alerts',
      'expired-demo_sessions',
      { alerts: [] as { id: string; direction: 'above'; target: number; createdAt: number }[] },
      (state) =>
        state.alerts.push({
          id: 'new-during-cleanup',
          direction: 'above',
          target: 2,
          createdAt: now,
        }),
    );
    await store.update('portfolio_history', 'keep', { expiresAt: now - 1 }, () => undefined);

    const preview = await pruneExpiredDocuments(database, { now, limit: 1, dryRun: true });
    expect(preview.total).toBe(expiringDocumentNamespaces.length);
    expect(preview.namespaces.demo_sessions).toBe(1);
    expect(await store.get('demo_sessions', 'expired-demo_sessions')).toEqual({
      expiresAt: now - 1,
    });
    expect(await store.get('alert_registry', 'sessions')).toEqual({
      ids: ['expired-demo_sessions', 'active-demo_sessions', 'legacy-demo_sessions', 'orphan'],
    });

    const deleted = await pruneExpiredDocuments(database, { now, limit: 1 });
    expect(deleted).toMatchObject({ dryRun: false, total: expiringDocumentNamespaces.length });
    for (const namespace of expiringDocumentNamespaces) {
      expect(await store.get(namespace, `expired-${namespace}`)).toBeNull();
      expect(await store.get(namespace, `active-${namespace}`)).toEqual({ expiresAt: now + 1 });
      expect(await store.get(namespace, `legacy-${namespace}`)).toEqual({ legacy: true });
    }
    expect(await store.get('alert_registry', 'sessions')).toEqual({
      ids: ['expired-demo_sessions', 'active-demo_sessions', 'legacy-demo_sessions'],
    });
    expect(await store.get('alerts', 'expired-demo_sessions')).toEqual({
      alerts: [{ id: 'new-during-cleanup', direction: 'above', target: 2, createdAt: now }],
    });
    expect(await store.get('portfolio_history', 'keep')).toEqual({ expiresAt: now - 1 });
    expect((await pruneExpiredDocuments(database, { now, limit: 1 })).total).toBe(0);
    await pruneExpiredDocuments(database, { now: now + 31 * 86400000 });
    expect(await store.get('alert_registry', 'sessions')).toEqual({
      ids: ['legacy-demo_sessions'],
    });
  });

  it('keeps a concurrently registered alert visible when its demo session expires', async () => {
    const store = createDocumentStore(scopedDatabase.database);
    const now = Date.now();
    const sessionId = 'session-racing-with-cleanup';
    await store.update('demo_sessions', sessionId, { expiresAt: now - 1 }, () => undefined);
    await store.update('alert_registry', 'sessions', { ids: [] as string[] }, (state) => {
      state.ids = [];
    });

    const cleanup = pruneExpiredDocuments(scopedDatabase.database, { now });
    const registration = store.updateMany!([
      {
        namespace: 'alerts',
        id: sessionId,
        initial: {
          alerts: [] as { id: string; direction: string; target: number; createdAt: number }[],
        },
        mutate: (value) => {
          (value as { alerts: unknown[] }).alerts.push({
            id: 'racing-alert',
            direction: 'above',
            target: 2,
            createdAt: now,
          });
        },
      },
      {
        namespace: 'alert_registry',
        id: 'sessions',
        initial: { ids: [] as string[] },
        mutate: (value) => {
          const state = value as { ids: string[] };
          if (!state.ids.includes(sessionId)) state.ids.push(sessionId);
        },
      },
    ]);
    await Promise.all([cleanup, registration]);

    expect(await store.get('alerts', sessionId)).toMatchObject({
      alerts: [{ id: 'racing-alert' }],
    });
    expect(await store.get('alert_registry', 'sessions')).toEqual({ ids: [sessionId] });
  });

  it('loads only alert sessions that still need evaluation or event pruning', async () => {
    const store = createDocumentStore(scopedDatabase.database);
    const cutoff = 1000;
    await store.update('alerts', 'open-alerts', { alerts: [] as unknown[] }, (state) => {
      state.alerts.push({ id: 'open', createdAt: 1200, direction: 'above', target: 2 });
    });
    await store.update('alerts', 'hit-alerts', { alerts: [] as unknown[] }, (state) => {
      state.alerts.push({
        id: 'hit',
        createdAt: 100,
        direction: 'above',
        target: 2,
        hit: { time: 200, price: 3 },
      });
    });
    await store.update(
      'alerts',
      'old-events',
      { alerts: [], events: [{ id: 'old', time: 10 }] },
      () => undefined,
    );
    await store.update(
      'alerts',
      'inactive',
      { alerts: [{ id: 'hit', hit: { time: 200 } }], events: [] },
      () => undefined,
    );

    const selected = await store.getMany!(
      'alerts',
      ['open-alerts', 'hit-alerts', 'old-events', 'inactive'],
      {
        alertsNeedingWorkBefore: cutoff,
      },
    );
    expect([...selected.keys()].sort()).toEqual(['old-events', 'open-alerts']);
  });

  it('upgrades a legacy document store and preserves data across a database restart', async () => {
    const legacySchema = `${schema}_legacy`;
    await adminPool.query(`CREATE SCHEMA ${legacySchema}`);
    const legacyUrl = new URL(connectionString!);
    legacyUrl.searchParams.set('options', `-c search_path=${legacySchema}`);
    const firstStorage = createDatabase(legacyUrl.toString());
    try {
      await migrate(firstStorage.database, [migrations[0]!]);
      const legacyStore = createDocumentStore(firstStorage.database);
      await legacyStore.update('demo_sessions', 'existing-session', { expiresAt: 200_000 }, () => {
        // Preserve the data written by the pre-index schema.
      });
      await firstStorage.close();

      const restartedStorage = createDatabase(legacyUrl.toString());
      try {
        await migrate(restartedStorage.database);
        expect(
          await createDocumentStore(restartedStorage.database).get(
            'demo_sessions',
            'existing-session',
          ),
        ).toEqual({ expiresAt: 200_000 });
        const index = await restartedStorage.database.query<{ exists: boolean }>(
          `SELECT EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE schemaname = current_schema() AND indexname = 'service_documents_expiry'
          ) AS exists`,
        );
        expect(index.rows[0]?.exists).toBe(true);
      } finally {
        await restartedStorage.close();
      }
    } finally {
      await adminPool.query(`DROP SCHEMA IF EXISTS ${legacySchema} CASCADE`);
    }
  });
});
