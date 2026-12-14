import type { FastifyInstance } from 'fastify';
import type { DocumentStore } from './db.js';
import { createSessionService, serviceError } from './sessions.js';
import { registerWalletSession } from './wallet-session.js';
import { registerAlerts } from './alerts.js';
import { createAlertWorker, type AlertTrade } from './alert-worker.js';
import { registerPortfolio, type PortfolioDependencies } from './portfolio.js';
import { registerPoints } from './points.js';
import { registerReferrals } from './referrals.js';
import { registerClaims } from './claims.js';
import { registerOutcomes } from './outcomes.js';
import { registerAdmin } from './admin.js';
import { registerWalletReferrals } from './wallet-referrals.js';
import type { StorageState } from '@whaledex/shared/storage-status';
import type { AlertTradeRange, AlertTradeRangeResult } from './market-trades.js';
import type { ExpiredDocumentCleanupOptions } from './db.js';

export type ApplicationDependencies = PortfolioDependencies & {
  store?: DocumentStore;
  origin?: string;
  now?: () => number;
  loadAlertTrades?: (range: AlertTradeRange) => Promise<AlertTrade[] | AlertTradeRangeResult>;
  storageStatus?: () => StorageState;
  cleanupExpiredDocuments?: (options: ExpiredDocumentCleanupOptions) => Promise<{
    dryRun: boolean;
    limit: number;
    total: number;
    namespaces: Record<string, number>;
  }>;
  alertPollMs?: number;
  adminWallets?: ReadonlySet<string>;
};

export function registerApplicationServices(
  app: FastifyInstance,
  dependencies: ApplicationDependencies = {},
) {
  const { store, origin = 'http://localhost:3000', now = Date.now } = dependencies;
  const sessions = store ? createSessionService({ store, origin, now }) : null;
  registerAdmin(app, { store, sessions, origin, now, adminWallets: dependencies.adminWallets });
  registerPortfolio(app, dependencies);
  registerOutcomes(app, store && sessions ? { store, sessions, now } : undefined);
  const readWallet =
    store && sessions && registerWalletSession(app, { store, sessions, origin, now });
  if (store && sessions) registerAlerts(app, { store, sessions, now });
  if (store && sessions && readWallet) registerPoints(app, { store, sessions, now, readWallet });
  if (store && sessions && readWallet)
    registerWalletReferrals(app, { store, sessions, now, readWallet });
  if (store && sessions) registerReferrals(app, { store, sessions });
  if (store && sessions) registerClaims(app, { store, sessions, now });
  if (store && dependencies.loadAlertTrades) {
    const worker = createAlertWorker({ store, loadTrades: dependencies.loadAlertTrades, now });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let active: Promise<void> | undefined;
    const poll = () => {
      const storageStatus = dependencies.storageStatus?.();
      if (storageStatus && storageStatus !== 'ready') {
        if (!stopped) timer = setTimeout(poll, Math.max(1000, dependencies.alertPollMs ?? 15000));
        return;
      }
      active = worker
        .tick()
        .catch(() => {
          app.log.warn({ code: 'ALERT_PRICE_UNAVAILABLE' }, 'Alert poll failed');
        })
        .finally(() => {
          if (!stopped) timer = setTimeout(poll, Math.max(1000, dependencies.alertPollMs ?? 15000));
        });
    };
    app.addHook('onReady', async () => {
      poll();
    });
    app.addHook('onClose', async () => {
      stopped = true;
      clearTimeout(timer);
      await active;
    });
  }
  if (dependencies.cleanupExpiredDocuments) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let active: Promise<void> | undefined;
    const schedule = (delay: number) => {
      if (stopped) return;
      timer = setTimeout(run, delay);
      timer.unref?.();
    };
    const run = () => {
      if (stopped) return;
      const storageStatus = dependencies.storageStatus?.();
      if (storageStatus && storageStatus !== 'ready') {
        schedule(15000);
        return;
      }
      active = (async () => {
        const preview = await dependencies.cleanupExpiredDocuments!({
          now: now(),
          limit: 100,
          dryRun: true,
        });
        if (preview.total) app.log.info({ cleanup: preview }, 'Expired document cleanup preview');
        const deleted = await dependencies.cleanupExpiredDocuments!({
          now: now(),
          limit: 100,
          dryRun: false,
        });
        if (deleted.total) app.log.info({ cleanup: deleted }, 'Expired documents removed');
      })()
        .catch((error) => {
          app.log.warn(
            { code: (error as { code?: string } | null)?.code ?? 'DATABASE_CLEANUP' },
            'Expired document cleanup failed',
          );
        })
        .finally(() => schedule(5 * 60_000));
    };
    app.addHook('onReady', run);
    app.addHook('onClose', async () => {
      stopped = true;
      clearTimeout(timer);
      await active;
    });
  }
  app.get('/v1/demo/session', async (request, reply) => {
    if (!sessions) throw serviceError(503, 'Application storage unavailable');
    await sessions.resolveDemoSession(request, reply);
    return { mode: 'sandbox', persistent: true };
  });
  return sessions;
}
