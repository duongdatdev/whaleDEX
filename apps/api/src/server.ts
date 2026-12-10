import { config } from 'dotenv';
import { buildApp } from './app.js';
import { parseEnv } from './env.js';
import { createDatabase, createDocumentStore, migrate } from './db.js';

config({ path: new URL('../.env', import.meta.url), quiet: true });
const env = parseEnv(process.env);
const storage = env.DATABASE_URL ? createDatabase(env.DATABASE_URL) : undefined;
if (storage) await migrate(storage.database);
const app = buildApp(
  { logger: true },
  {
    defaultNetwork: env.DEFAULT_SUI_NETWORK,
    grpcUrl: env.SUI_GRPC_URL,
    timeoutMs: env.SUI_GRPC_TIMEOUT_MS,
  },
  { store: storage ? createDocumentStore(storage.database) : undefined, origin: env.APP_ORIGIN },
);
if (storage) app.addHook('onClose', () => storage.close());

async function shutdown(signal: string) {
  app.log.info({ signal }, 'Shutting down server');
  try {
    await app.close();
  } catch (error) {
    app.log.error(error);
    process.exitCode = 1;
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
