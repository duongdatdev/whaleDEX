import { config } from 'dotenv';
import { createDatabase, migrate } from './db.js';
import { parseEnv } from './env.js';

config({ path: new URL('../.env', import.meta.url), quiet: true });
const env = parseEnv(process.env);
if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required for migrations');
const { database, close } = createDatabase(env.DATABASE_URL);
try {
  await migrate(database);
} finally {
  await close();
}
