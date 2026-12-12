import { z } from 'zod';

export const createAlertSchema = z
  .object({ direction: z.enum(['above', 'below']), target: z.number().finite().positive() })
  .strict();
export const alertSchema = createAlertSchema.extend({
  id: z.string().uuid(),
  createdAt: z.number().nonnegative(),
  hit: z.object({ time: z.number().nonnegative(), price: z.number().positive() }).optional(),
});
export const alertResponseSchema = z.object({
  alerts: z.array(alertSchema),
  persistent: z.literal(true),
});
export type ApplicationAlert = z.infer<typeof alertSchema>;
export const portfolioWalletSchema = z.object({
  network: z.literal('testnet'),
  owner: z.string().regex(/^0x[a-f0-9]{64}$/),
  updatedAt: z.number().nonnegative(),
  balances: z.array(
    z.object({
      symbol: z.enum(['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC']),
      coinType: z.string(),
      decimals: z.number().int().min(0).max(18),
      raw: z.string().regex(/^\d+$/),
    }),
  ),
  valuation: z
    .object({
      quote: z.literal('DBUSDC'),
      asOf: z.number().int().nonnegative(),
      partialValue: z.number().finite().nonnegative(),
      valuedAssets: z.number().int().nonnegative(),
      totalAssets: z.number().int().nonnegative(),
      missingPrices: z.array(
        z.object({
          symbol: z.enum(['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC']),
          raw: z.string().regex(/^\d+$/),
          decimals: z.number().int().min(0).max(18),
        }),
      ),
    })
    .optional(),
});
export type PortfolioWallet = z.infer<typeof portfolioWalletSchema>;
export const portfolioHistorySchema = z.object({
  owner: z.string(),
  scope: z.literal('supported-wallet-tokens'),
  quote: z.literal('DBUSDC'),
  requestedDays: z.number().int().positive(),
  recordedDays: z.number().int().nonnegative(),
  complete: z.boolean(),
  pnl: z.null(),
  snapshots: z.array(
    z.object({
      time: z.number(),
      value: z.number().finite().nonnegative().nullable(),
      missingPrices: z.array(z.string()),
      partialValue: z.number().finite().nonnegative().optional(),
      valuedAssets: z.number().int().nonnegative().optional(),
      totalAssets: z.number().int().nonnegative().optional(),
      source: z.literal('observed'),
    }),
  ),
});
export type PortfolioHistory = z.infer<typeof portfolioHistorySchema>;
export const portfolioPnlSchema = z.object({
  owner: z.string().regex(/^0x[a-f0-9]{64}$/),
  managerId: z.string().regex(/^0x[a-f0-9]{64}$/),
  network: z.literal('testnet'),
  quote: z.literal('DBUSDC'),
  scope: z.enum(['balance-manager:SUI_DBUSDC', 'balance-manager:spot']),
  updatedAt: z.number().int().nonnegative(),
  realized: z.number().finite().nullable(),
  unrealized: z.number().finite().nullable(),
  currentValue: z.number().finite().nonnegative().nullable(),
  estimate: z
    .object({
      realized: z.number().finite().nullable(),
      unrealized: z.number().finite().nullable(),
      currentValue: z.number().finite().nonnegative().nullable(),
      suiAsOf: z.number().int().positive().nullable(),
      deepAsOf: z.number().int().positive().nullable(),
      usesTransferBasis: z.boolean(),
    })
    .optional(),
  realizedSeries: z
    .array(
      z.object({
        time: z.number().int().nonnegative(),
        value: z.number().finite(),
      }),
    )
    .default([]),
  coverage: z.object({
    observedFills: z.number().int().nonnegative(),
    mayBeTruncated: z.boolean(),
    outsideTransfersKnown: z.literal(false),
    activityAvailable: z.boolean(),
    activityMayBeTruncated: z.boolean(),
    observedActivity: z.number().int().nonnegative(),
    managerTransfers: z.number().int().nonnegative(),
    walletSwaps: z.number().int().nonnegative(),
    externalTransfers: z.number().int().nonnegative(),
    unclassifiedActivity: z.number().int().nonnegative(),
    walletGasSuiRaw: z.string().regex(/^-?\d+$/),
    unsupportedMarkets: z.array(z.string()),
    unknownBasisAssets: z.array(z.string()),
    unpricedFees: z.number().int().nonnegative(),
    complete: z.boolean(),
    reasons: z.array(z.string()),
  }),
});
export type PortfolioPnl = z.infer<typeof portfolioPnlSchema>;
export const pointsLedgerSchema = z.object({
  mode: z.literal('sandbox'),
  total: z.number().int().nonnegative(),
  entries: z.array(
    z.object({
      id: z.string(),
      period: z.string(),
      points: z.number().int(),
      finalized: z.boolean(),
      createdAt: z.number(),
    }),
  ),
});
export type PointsLedger = z.infer<typeof pointsLedgerSchema>;
export const walletPointsSchema = pointsLedgerSchema.extend({
  mode: z.literal('wallet'),
  canCheckIn: z.boolean(),
});
export const referralCodeSchema = z.string().regex(/^[A-Z0-9-]{4,16}$/);
export const referralsSchema = z.object({
  claims: z
    .array(z.object({ id: z.string(), amount: z.number().positive(), time: z.number() }))
    .default([]),
  mode: z.literal('sandbox'),
  appliedCode: z.string().nullable(),
  codes: z.array(
    z.object({
      code: z.string(),
      referrals: z.number().int().nonnegative(),
      rewards: z.number().nonnegative(),
    }),
  ),
  available: z.number().nonnegative(),
  claimed: z.number().nonnegative(),
});
export type Referrals = z.infer<typeof referralsSchema>;
export const outcomeMarketSchema = z.object({
  id: z.string(),
  chances: z.array(z.number().min(0).max(100)),
  volume: z.number().nonnegative(),
  interest: z.number().nonnegative(),
  category: z.string(),
  title: z.string(),
  unit: z.string(),
  initial: z.string(),
  close: z.string(),
  target: z.string(),
  yes: z.boolean(),
  rule: z.string(),
});
export const outcomeTicketSchema = z.object({
  marketId: z.string(),
  side: z.boolean(),
  createdAt: z.number(),
  status: z.enum(['open', 'settled']),
  settledAt: z.number().optional(),
  result: z.boolean().optional(),
  correct: z.boolean().optional(),
});
export type OutcomeTicket = z.infer<typeof outcomeTicketSchema>;
export const outcomesSchema = z.object({
  tickets: z.array(outcomeTicketSchema).default([]),
  mode: z.literal('sandbox'),
  markets: z.array(outcomeMarketSchema),
});
export type OutcomeMarket = z.infer<typeof outcomeMarketSchema>;
