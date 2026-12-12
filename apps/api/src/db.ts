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
  {
    id: '002_service_document_expiry_index',
    sql: `CREATE INDEX service_documents_expiry
    ON service_documents (namespace, ((state->>'expiresAt')::numeric))
    WHERE state->>'expiresAt' ~ '^[0-9]+$'`,
  },
];

export const expiringDocumentNamespaces = [
  'demo_sessions',
  'wallet_sessions',
  'admin_wallet_sessions',
  'wallet_challenges',
  'admin_wallet_challenges',
] as const;

export type ExpiredDocumentCleanupOptions = {
  now: number;
  limit?: number;
  dryRun?: boolean;
};
export type ExpiredDocumentCleanupResult = {
  dryRun: boolean;
  limit: number;
  total: number;
  namespaces: Record<(typeof expiringDocumentNamespaces)[number], number>;
};

export async function pruneExpiredDocuments(
  database: Database,
  { now, limit = 100, dryRun = false }: ExpiredDocumentCleanupOptions,
): Promise<ExpiredDocumentCleanupResult> {
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('INVALID_CLEANUP_TIME');
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
    throw new Error('INVALID_CLEANUP_LIMIT');
  return database.transaction(async (db) => {
    const namespaces = Object.fromEntries(
      expiringDocumentNamespaces.map((namespace) => [namespace, 0]),
    ) as ExpiredDocumentCleanupResult['namespaces'];

    for (const namespace of expiringDocumentNamespaces) {
      const sql = dryRun
        ? `WITH expired AS MATERIALIZED (
            SELECT ctid, id FROM service_documents
            WHERE namespace = $1 AND state->>'expiresAt' ~ '^[0-9]+$'
              AND (state->>'expiresAt')::numeric <= $2::numeric
            ORDER BY (state->>'expiresAt')::numeric, id
            LIMIT $3 FOR UPDATE SKIP LOCKED
          ) SELECT id FROM expired`
        : `WITH expired AS MATERIALIZED (
            SELECT ctid, id FROM service_documents
            WHERE namespace = $1 AND state->>'expiresAt' ~ '^[0-9]+$'
              AND (state->>'expiresAt')::numeric <= $2::numeric
            ORDER BY (state->>'expiresAt')::numeric, id
            LIMIT $3 FOR UPDATE SKIP LOCKED
          ) DELETE FROM service_documents AS documents
            USING expired WHERE documents.ctid = expired.ctid
            RETURNING documents.id`;
      const result = await db.query<{ id: string }>(sql, [namespace, now, limit]);
      namespaces[namespace] = result.rows.length;
    }

    if (!dryRun) {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        'alert_registry',
        'sessions',
      ]);
      await db.query(
        `UPDATE service_documents
        SET state = jsonb_set(
          state,
          '{ids}',
          COALESCE((
            SELECT jsonb_agg(to_jsonb(s.session_id))
            FROM jsonb_array_elements_text(state->'ids') AS s(session_id)
            WHERE EXISTS (
              SELECT 1 FROM service_documents AS session_documents
              WHERE session_documents.namespace = 'demo_sessions' AND session_documents.id = s.session_id
                AND (session_documents.state->>'expiresAt' !~ '^[0-9]+$'
                  OR session_documents.state->>'expiresAt' IS NULL
                  OR (session_documents.state->>'expiresAt')::numeric > $1::numeric)
            ) OR EXISTS (
              SELECT 1 FROM service_documents AS alert_documents
              WHERE alert_documents.namespace = 'alerts' AND alert_documents.id = s.session_id
                AND jsonb_typeof(alert_documents.state->'alerts') = 'array'
                AND EXISTS (
                  SELECT 1 FROM jsonb_array_elements(alert_documents.state->'alerts') AS alert(item)
                  WHERE NOT (alert.item ? 'hit')
                    AND alert.item->>'createdAt' ~ '^[0-9]+$'
                    AND (alert.item->>'createdAt')::numeric >= $1::numeric - 2592000000
                )
            )
          ), '[]'::jsonb),
          false
        ), version = version + 1, updated_at = now()
        WHERE namespace = 'alert_registry' AND id = 'sessions'
          AND jsonb_typeof(state->'ids') = 'array'`,
        [now],
      );
    }

    return {
      dryRun,
      limit,
      total: Object.values(namespaces).reduce((total, count) => total + count, 0),
      namespaces,
    };
  });
}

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
  getMany?<T>(
    namespace: string,
    ids: string[],
    options?: { alertsNeedingWorkBefore?: number },
  ): Promise<Map<string, T>>;
  update<T, R>(namespace: string, id: string, initial: T, mutate: (state: T) => R): Promise<R>;
  updateMany?(operations: DocumentMutation[]): Promise<unknown[]>;
}

export type DocumentMutation = {
  namespace: string;
  id: string;
  initial: unknown;
  mutate: (state: unknown) => unknown;
};

export function createDocumentStore(database: Database): DocumentStore {
  return {
    async get<T>(namespace: string, id: string) {
      const result = await database.query<{ state: T }>(
        'SELECT state FROM service_documents WHERE namespace = $1 AND id = $2',
        [namespace, id],
      );
      return result.rows[0]?.state ?? null;
    },
    async getMany<T>(
      namespace: string,
      ids: string[],
      options?: { alertsNeedingWorkBefore?: number },
    ) {
      if (ids.length === 0) return new Map<string, T>();
      const needsWork =
        options?.alertsNeedingWorkBefore !== undefined
          ? `AND (
          EXISTS (
            SELECT 1 FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(state->'alerts') = 'array' THEN state->'alerts' ELSE '[]'::jsonb END
            ) AS alert(item) WHERE NOT (alert.item ? 'hit')
          ) OR jsonb_array_length(
            CASE WHEN jsonb_typeof(state->'events') = 'array' THEN state->'events' ELSE '[]'::jsonb END
          ) > 500 OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(state->'events') = 'array' THEN state->'events' ELSE '[]'::jsonb END
            ) AS event(item)
            WHERE event.item->>'time' ~ '^[0-9]+$'
              AND (event.item->>'time')::numeric < $3::numeric
          )
        )`
          : '';
      const result = await database.query<{ id: string; state: T }>(
        `SELECT id, state FROM service_documents WHERE namespace = $1 AND id = ANY($2::text[]) ${needsWork}`,
        options?.alertsNeedingWorkBefore === undefined
          ? [namespace, ids]
          : [namespace, ids, options.alertsNeedingWorkBefore],
      );
      return new Map(result.rows.map(({ id, state }) => [id, state]));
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
    async updateMany(operations) {
      return database.transaction(async (db) => {
        const ordered = [...operations].sort((left, right) =>
          `${left.namespace}:${left.id}`.localeCompare(`${right.namespace}:${right.id}`),
        );
        for (const operation of ordered) {
          await db.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
            operation.namespace,
            operation.id,
          ]);
        }
        const outputs = new Map<string, unknown>();
        for (const operation of ordered) {
          const result = await db.query<{ state: unknown }>(
            'SELECT state FROM service_documents WHERE namespace = $1 AND id = $2 FOR UPDATE',
            [operation.namespace, operation.id],
          );
          const state = result.rows[0]?.state ?? structuredClone(operation.initial);
          outputs.set(`${operation.namespace}:${operation.id}`, operation.mutate(state));
          await db.query(
            `INSERT INTO service_documents (namespace, id, state) VALUES ($1, $2, $3)
            ON CONFLICT (namespace, id) DO UPDATE SET state = EXCLUDED.state, version = service_documents.version + 1, updated_at = now()`,
            [operation.namespace, operation.id, JSON.stringify(state)],
          );
        }
        return operations.map((operation) => outputs.get(`${operation.namespace}:${operation.id}`));
      });
    },
  };
}
