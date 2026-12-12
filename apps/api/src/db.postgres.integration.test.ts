import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, createDocumentStore, migrate, migrations } from './db.js';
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
});
