import { z } from 'zod';

export * from './sui-networks.js';
export * from './application.js';

export const healthResponseSchema = z.object({ status: z.literal('ok') });

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export * from './markets.js';
export * from './explorer.js';
export * from './demo-content.js';
export * from './admin.js';
export { walletReferralsSchema, type WalletReferrals } from './wallet-referrals.js';
export {
  activityLeaderboardSchema,
  walletActivityPeriodSchema,
  type ActivityLeaderboard,
} from './activity-leaderboard.js';
export {
  actions as earnActions,
  initialPosition as initialEarnPosition,
  available as availableEarn,
  move as moveEarn,
  suiPrice as demoSuiPrice,
  loanToValue as demoLoanToValue,
  liquidationThreshold as demoLiquidationThreshold,
  display as displayEarn,
  tokens as earnTokens,
  type Position as EarnPosition,
  type Asset as EarnAsset,
  type EarnAction,
} from './earn-demo.js';

export * from './accounts.js';

export * from './account-demo.js';

export {
  historyLimit,
  historyDays,
  managerId,
  normalizeAccountHistory,
  spotHistoryResponseSchema,
  type SpotAccountHistory,
} from './account-history.js';
