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
import Fastify, { type FastifyServerOptions } from 'fastify';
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
  } = {},
) {
  const defaultNetwork = suiNetworkNameSchema.parse(network.defaultNetwork);
  const checkSui =
    dependencies.checkSui ??
    createSuiReadinessCheck({
      network: defaultNetwork,
      grpcUrl: network.grpcUrl,
      timeoutMs: network.timeoutMs,
    });
  const app = Fastify(options);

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

  app.get<{ Reply: SuiReadiness }>('/ready', async (_request, reply) => {
    const readiness = await checkSui();
    return reply
      .header('Cache-Control', 'no-store')
      .code(readiness.status === 'ok' ? 200 : 503)
      .send(readiness);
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
