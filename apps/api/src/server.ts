import { config } from 'dotenv';
import { buildApp } from './app.js';
import { parseEnv } from './env.js';
import { createStorageRuntime } from './storage-runtime.js';
import { createPortfolioPricesReader } from './market-reference.js';
import { createAlertTradesReader } from './market-trades.js';

config({ path: new URL('../.env', import.meta.url), quiet: true });
const env = parseEnv(process.env);
const storage = createStorageRuntime(env.DATABASE_URL, {
  onError: () => app.log.warn({ code: 'DATABASE_ERROR' }, 'PostgreSQL check failed'),
});
const readAlertTrades = createAlertTradesReader();
const app = buildApp(
  {
    logger: {
      serializers: {
        err: () => ({ type: 'Error', message: 'Redacted', stack: '' }),
        req: () => ({ redacted: true }),
      },
    },
  },
  {
    defaultNetwork: env.DEFAULT_SUI_NETWORK,
    grpcUrl: env.SUI_GRPC_URL,
    timeoutMs: env.SUI_GRPC_TIMEOUT_MS,
  },
  {
    store: storage.documentStore,
    storageStatus: () => storage.status,
    cleanupExpiredDocuments: (options) => storage.cleanupExpiredDocuments(options),
    origin: env.APP_ORIGIN,
    adminWallets: new Set(env.ADMIN_WALLET_ADDRESSES),
    loadAlertTrades: readAlertTrades,
    loadPortfolioPrices: createPortfolioPricesReader(),
  },
);
let closing: Promise<void> | undefined;
function closeApp() {
  closing ??= app.close().finally(() => storage.close());
  return closing;
}

async function shutdown(signal: string) {
  app.log.info({ signal }, 'Shutting down server');
  try {
    await closeApp();
  } catch {
    app.log.error('Server shutdown failed');
    process.exitCode = 1;
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  storage.start();
  await app.listen({ host: env.HOST, port: env.PORT });
} catch {
  app.log.error('Server startup failed');
  process.exitCode = 1;
  await closeApp();
}
