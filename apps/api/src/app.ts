import { registerDemoAccountRoutes } from './demo-accounts/routes.js';
import type { DemoDependencies } from './demo-accounts/store.js';
import {
  registerTransactionRoutes,
  createTransactionReader,
  type TransactionReader,
} from './transactions/routes.js';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import {
  registerAccountRoutes,
  createAccountReader,
  type AccountReader,
} from './accounts/routes.js';
import Fastify, { LogController, type FastifyServerOptions } from 'fastify';
import {
  DEFAULT_SUI_NETWORK,
  resolveSuiConnection,
  healthResponseSchema,
  suiNetworkNameSchema,
  supportedSuiNetworks,
  type HealthResponse,
  type SuiNetworkName,
  type SuiNetworksResponse,
  type SuiReadiness,
} from '@whaledex/shared';
import { createSuiReadinessCheck } from './sui.js';
import { registerMarketRoutes } from './markets.js';
import {
  registerApplicationServices,
  type ApplicationDependencies,
} from './application-services.js';
import { registerExplorerRoutes, createExplorerReader } from './explorer.js';
import { registerDemoContentRoutes } from './demo-content.js';
import { registerLeaderboardRoutes } from './leaderboard.js';
import { registerActivityLeaderboard } from './activity-leaderboard.js';
import { registerReadControls } from './read-controls.js';
import { createPortfolioPnlFillReader } from './portfolio-pnl.js';
import { createPortfolioPnlMarkReader } from './portfolio-pnl-marks.js';
import { pnlMarkets } from './portfolio-pnl.js';
import { createPortfolioWalletActivityReader } from './portfolio-wallet-activity.js';
import { storageStatusResponseSchema, type StorageState } from '@whaledex/shared/storage-status';

export function buildApp(
  options: FastifyServerOptions = {},
  network: { defaultNetwork: SuiNetworkName; grpcUrl?: string; timeoutMs?: number } = {
    defaultNetwork: DEFAULT_SUI_NETWORK,
  },
  dependencies: ApplicationDependencies & {
    demoAccounts?: DemoDependencies;
    transactionReader?: TransactionReader;
    accountReader?: AccountReader;
    checkSui?: () => Promise<SuiReadiness>;
    storageStatus?: () => StorageState;
  } = {},
) {
  const defaultNetwork = suiNetworkNameSchema.parse(network.defaultNetwork);
  const readSui =
    dependencies.checkSui ??
    createSuiReadinessCheck({
      network: defaultNetwork,
      grpcUrl: network.grpcUrl,
      timeoutMs: network.timeoutMs,
    });
  // Fastify's default request logs include the raw URL and user-controlled request IDs.
  const app = Fastify({
    ...options,
    logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: false,
  });

  async function checkSui() {
    const start = performance.now();
    const result = await readSui().catch(() => ({
      status: 'unavailable' as const,
      network: defaultNetwork,
      code: 'SUI_UNAVAILABLE' as const,
    }));
    const fields = {
      event: 'sui_readiness',
      network: defaultNetwork,
      latencyMs: Math.round(performance.now() - start),
      status: result.status,
    };
    if (result.status === 'ok') app.log.info(fields);
    else app.log.warn({ ...fields, code: result.code });
    return result;
  }

  app.addHook('onResponse', async (request, reply) => {
    if (reply.statusCode < 500) return;
    request.log.warn({
      event: 'api_unavailable',
      route: request.routeOptions.url,
      statusCode: reply.statusCode,
      latencyMs: Math.round(reply.elapsedTime),
    });
  });

  app.setErrorHandler((error, _request, reply) => {
    const failure = error as {
      code?: string;
      message?: string;
      name?: string;
      statusCode?: number;
    };
    if (failure.code === 'DATABASE_UNAVAILABLE') {
      const reason = /^DATABASE_[A-Z_]+$/.test(failure.message ?? '')
        ? failure.message
        : 'DATABASE_UNAVAILABLE';
      return reply
        .code(503)
        .send({ error: reason, message: 'Application storage is unavailable.' });
    }
    const statusCode = failure.statusCode ?? 500;
    return reply.code(statusCode).send({
      statusCode,
      error: statusCode >= 500 ? 'Internal Server Error' : failure.name,
      message: statusCode >= 500 ? 'Internal Server Error' : failure.message,
    });
  });

  app.get<{ Reply: HealthResponse }>('/health', async () => {
    return healthResponseSchema.parse({ status: 'ok' });
  });
  registerReadControls(app);
  const testnetProvider =
    defaultNetwork === 'testnet' ? { grpcUrl: network.grpcUrl, timeoutMs: network.timeoutMs } : {};
  registerMarketRoutes(app, testnetProvider);
  registerExplorerRoutes(app, createExplorerReader(testnetProvider));
  registerDemoContentRoutes(app);
  registerLeaderboardRoutes(app);
  registerActivityLeaderboard(app, { now: dependencies.now });

  app.get<{
    Reply: SuiReadiness & { storage: { status: StorageState } };
  }>('/ready', async (_request, reply) => {
    const readiness = await checkSui();
    const storageStatus = dependencies.storageStatus?.() ?? 'not_configured';
    return reply
      .header('Cache-Control', 'no-store')
      .code(readiness.status === 'ok' ? 200 : 503)
      .send({ ...readiness, storage: { status: storageStatus } });
  });

  app.get('/ready/application', async (_request, reply) => {
    const [sui, storage] = await Promise.all([
      checkSui(),
      Promise.resolve(dependencies.storageStatus?.() ?? 'not_configured'),
    ]);
    const ready = sui.status === 'ok' && storage === 'ready';
    return reply
      .header('Cache-Control', 'no-store')
      .code(ready ? 200 : 503)
      .send({ sui, storage: { status: storage } });
  });

  app.get('/v1/status', async (_request, reply) => {
    return reply.header('Cache-Control', 'no-store').send(
      storageStatusResponseSchema.parse({
        storage: { status: dependencies.storageStatus?.() ?? 'not_configured' },
      }),
    );
  });

  const connection = resolveSuiConnection({
    network: defaultNetwork,
    grpcUrl: network.grpcUrl,
    timeoutMs: network.timeoutMs,
  });
  const client = new SuiGrpcClient({
    network: connection.network,
    baseUrl: connection.grpcUrl,
    timeout: connection.timeoutMs,
  });
  registerTransactionRoutes(app, dependencies.transactionReader ?? createTransactionReader(client));
  const accountReader = dependencies.accountReader ?? createAccountReader(client);
  registerAccountRoutes(app, accountReader);

  app.get<{ Reply: SuiNetworksResponse }>('/v1/networks', async () => ({
    defaultNetwork,
    networks: [...supportedSuiNetworks],
  }));

  const sessions = registerApplicationServices(app, {
    ...dependencies,
    loadPortfolio: dependencies.loadPortfolio ?? accountReader.wallet?.bind(accountReader),
    loadPnlFills:
      dependencies.loadPnlFills ??
      createPortfolioPnlFillReader(fetch, dependencies.now ?? Date.now, async (digest) =>
        client.core.getTransaction({ digest, include: { events: true, effects: true } }),
      ),
    loadWalletActivity: dependencies.loadWalletActivity ?? createPortfolioWalletActivityReader(),
    loadManagerPortfolio:
      dependencies.loadManagerPortfolio ??
      (accountReader.portfolio
        ? (owner, manager) => accountReader.portfolio!(owner, manager)
        : undefined),
    loadPnlPoolPortfolios:
      dependencies.loadPnlPoolPortfolios ??
      (!dependencies.loadManagerPortfolio && accountReader.portfolio
        ? (owner, manager) =>
            Promise.all(
              pnlMarkets.map((market) => accountReader.portfolio!(owner, manager, market)),
            )
        : undefined),
    loadPnlMarks: dependencies.loadPnlMarks ?? createPortfolioPnlMarkReader(),
  });
  const { store } = dependencies;
  registerDemoAccountRoutes(
    app,
    dependencies.demoAccounts ?? (store && sessions ? { store, sessions } : undefined),
  );

  return app;
}
