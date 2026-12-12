import pg, { type QueryResult, type QueryResultRow } from 'pg';

export interface Database {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
  transaction<T>(operation: (database: Database) => Promise<T>): Promise<T>;
}

function connection(client: pg.PoolClient): Database {
  return {
    query: (sql, values) => client.query(sql, values),
    transaction: async (operation) => operation(connection(client)),
  };
}

export function createDatabase(
  connectionString: string,
  onIdleError: () => void = () =>
    process.emitWarning('PostgreSQL idle connection failed', { code: 'DATABASE_CONNECTION' }),
) {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
  pool.on('error', onIdleError);
  const database: Database = {
    query: (sql, values) => pool.query(sql, values),
    async transaction(operation) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await operation(connection(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
  return { database, close: () => pool.end() };
}

export const migrations = [
  {
    id: '001_service_documents',
    sql: `CREATE TABLE service_documents (
    namespace text NOT NULL,
    id text NOT NULL,
    state jsonb NOT NULL,
    version bigint NOT NULL DEFAULT 1,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (namespace, id)
  )`,
  },
];

export async function migrate(database: Database, pendingMigrations = migrations) {
  await database.transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('whaledex:migrations'))");
    await db.query(
      'CREATE TABLE IF NOT EXISTS service_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const migration of pendingMigrations) {
      const existing = await db.query('SELECT id FROM service_migrations WHERE id = $1', [
        migration.id,
      ]);
      if (existing.rowCount) continue;
      await db.query(migration.sql);
      await db.query('INSERT INTO service_migrations (id) VALUES ($1)', [migration.id]);
    }
  });
}

export interface DocumentStore {
  get<T>(namespace: string, id: string): Promise<T | null>;
  update<T, R>(namespace: string, id: string, initial: T, mutate: (state: T) => R): Promise<R>;
}

export function createDocumentStore(database: Database): DocumentStore {
  return {
    async get<T>(namespace: string, id: string) {
      const result = await database.query<{ state: T }>(
        'SELECT state FROM service_documents WHERE namespace = $1 AND id = $2',
        [namespace, id],
      );
      return result.rows[0]?.state ?? null;
    },
    async update(namespace, id, initial, mutate) {
      return database.transaction(async (db) => {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [namespace, id]);
        const result = await db.query(
          'SELECT state FROM service_documents WHERE namespace = $1 AND id = $2 FOR UPDATE',
          [namespace, id],
        );
        const state = result.rows[0]?.state ?? structuredClone(initial);
        const output = mutate(state);
        await db.query(
          `INSERT INTO service_documents (namespace, id, state) VALUES ($1, $2, $3)
          ON CONFLICT (namespace, id) DO UPDATE SET state = EXCLUDED.state, version = service_documents.version + 1, updated_at = now()`,
          [namespace, id, JSON.stringify(state)],
        );
        return output;
      });
    },
  };
}
