import { z } from 'zod';

export const walletActivityPeriodSchema = z.enum(['7', '30']);
export const activityLeaderboardSchema = z.object({
  mode: z.literal('indexed-testnet-activity'),
  network: z.literal('testnet'),
  market: z.literal('SUI_DBUSDC'),
  source: z.literal('deepbook-indexer'),
  period: walletActivityPeriodSchema,
  observedFillLimit: z.literal(100),
  mayBeTruncated: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
  sourceUpdatedAt: z.number().int().positive().nullable(),
  rows: z.array(
    z.object({
      rank: z.number().int().positive(),
      managerId: z.string().regex(/^0x[a-f0-9]{64}$/),
      baseVolume: z.number().finite().nonnegative(),
      fills: z.number().int().nonnegative(),
    }),
  ),
});
export type ActivityLeaderboard = z.infer<typeof activityLeaderboardSchema>;
