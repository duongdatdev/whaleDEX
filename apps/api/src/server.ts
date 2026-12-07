import { config } from 'dotenv';
import { buildApp } from './app.js';
import { parseEnv } from './env.js';
import { createDatabase, createDocumentStore, migrate } from './db.js';
import { createReferenceReader } from './market-reference.js';
import { createMarketTradesReader } from './market-trades.js';

config({ path: new URL('../.env', import.meta.url), quiet: true });
const env = parseEnv(process.env);
const storage = env.DATABASE_URL ? createDatabase(env.DATABASE_URL) : undefined;
if (storage) {
  try {
    await migrate(storage.database);
  } catch (error) {
    await storage.close();
    throw error;
  }
}
const readReference = createReferenceReader();
const readTrades = createMarketTradesReader();
const app = buildApp(
  { logger: true },
  {
    defaultNetwork: env.DEFAULT_SUI_NETWORK,
    grpcUrl: env.SUI_GRPC_URL,
    timeoutMs: env.SUI_GRPC_TIMEOUT_MS,
  },
  {
    store: storage ? createDocumentStore(storage.database) : undefined,
    origin: env.APP_ORIGIN,
    adminWallets: new Set(env.ADMIN_WALLET_ADDRESSES),
    loadAlertTrades: async () => {
      const market = await readTrades({ limit: 100, since: Date.now() - 600_000 });
      if (market.status === 'unavailable') throw new Error('ALERT_PRICE_UNAVAILABLE');
      return market.status === 'live' ? (market.data ?? []) : [];
    },
    loadPortfolioPrices: async () => {
      const reference = await readReference();
      const price = reference.data?.prices.SUI;
      return reference.status === 'live' && price != null && reference.sourceUpdatedAt != null
        ? [{ symbol: 'SUI', price, asOf: reference.sourceUpdatedAt }]
        : [];
    },
  },
);
let closing: Promise<void> | undefined;
function closeApp() {
  closing ??= app.close().finally(() => storage?.close());
  return closing;
}

async function shutdown(signal: string) {
  app.log.info({ signal }, 'Shutting down server');
  try {
    await closeApp();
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
  await closeApp();
}
