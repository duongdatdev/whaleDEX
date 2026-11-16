import { expect, it, vi } from 'vitest';
import { createDocumentStore, migrate, type Database } from './db.js';

it('runs each migration once under a transaction lock', async () => {
  const applied = new Set<string>();
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (sql.startsWith('SELECT id'))
      return { rows: [], rowCount: applied.has(String(values?.[0])) ? 1 : 0 };
    if (sql.startsWith('INSERT INTO service_migrations')) applied.add(String(values?.[0]));
    return { rows: [], rowCount: 0 };
  });
  const db = {
    query,
    transaction: async (fn: (db: Database) => Promise<unknown>) => fn(db as unknown as Database),
  } as unknown as Database;
  await migrate(db);
  await migrate(db);
  expect(
    query.mock.calls.filter(([sql]) => sql.startsWith('CREATE TABLE service_documents')),
  ).toHaveLength(1);
});

it('persists document mutations and returns the mutation result', async () => {
  let persisted: unknown;
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (sql.startsWith('SELECT state'))
      return { rows: persisted ? [{ state: persisted }] : [], rowCount: persisted ? 1 : 0 };
    if (sql.startsWith('INSERT INTO service_documents'))
      persisted = JSON.parse(String(values?.[2]));
    return { rows: [], rowCount: 0 };
  });
  const db = {
    query,
    transaction: async (fn: (db: Database) => Promise<unknown>) => fn(db as unknown as Database),
  } as unknown as Database;
  const store = createDocumentStore(db);
  expect(await store.update('test', 'one', { count: 0 }, (state) => ++state.count)).toBe(1);
  expect(await createDocumentStore(db).get('test', 'one')).toEqual({ count: 1 });
  expect(query.mock.calls.some(([sql]) => sql.includes('pg_advisory_xact_lock'))).toBe(true);
});
