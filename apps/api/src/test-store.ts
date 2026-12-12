import type { DocumentStore } from './db.js';

// Test adapter only. Production services always receive the PostgreSQL store.
export function createTestStore(): DocumentStore {
  const documents = new Map<string, unknown>();
  return {
    async get<T>(namespace: string, id: string) {
      return structuredClone((documents.get(`${namespace}:${id}`) as T) ?? null);
    },
    async update(namespace, id, initial, mutate) {
      const key = `${namespace}:${id}`;
      const state = structuredClone(documents.get(key) ?? initial) as typeof initial;
      const result = mutate(state);
      documents.set(key, structuredClone(state));
      return result;
    },
    async updateMany(operations) {
      return operations.map((operation) => {
        const key = `${operation.namespace}:${operation.id}`;
        const state = structuredClone(documents.get(key) ?? operation.initial);
        const output = operation.mutate(state);
        documents.set(key, structuredClone(state));
        return output;
      });
    },
  };
}
