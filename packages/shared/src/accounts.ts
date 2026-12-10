import { z } from 'zod';
export const accountHistoryMarketSchema = z.enum([
  'SUI_DBUSDC',
  'DEEP_SUI',
  'DEEP_DBUSDC',
  'DBUSDT_DBUSDC',
  'WAL_SUI',
  'WAL_DBUSDC',
  'DBTC_DBUSDC',
]);
export type AccountHistoryMarket = z.infer<typeof accountHistoryMarketSchema>;
export const marketAssetSymbols = {
  SUI_DBUSDC: ['SUI', 'DBUSDC'],
  DEEP_SUI: ['DEEP', 'SUI'],
  DEEP_DBUSDC: ['DEEP', 'DBUSDC'],
  DBUSDT_DBUSDC: ['DBUSDT', 'DBUSDC'],
  WAL_SUI: ['WAL', 'SUI'],
  WAL_DBUSDC: ['WAL', 'DBUSDC'],
  DBTC_DBUSDC: ['DBTC', 'DBUSDC'],
} as const satisfies Record<AccountHistoryMarket, readonly [string, string]>;
export const accountAssetSymbols = ['SUI', 'DBUSDC', 'DEEP', 'DBUSDT', 'WAL', 'DBTC'] as const;
export type AccountAssetSymbol = (typeof accountAssetSymbols)[number];
export const accountAssetDecimals = {
  SUI: 9,
  DBUSDC: 6,
  DEEP: 6,
  DBUSDT: 6,
  WAL: 9,
  DBTC: 8,
} as const satisfies Record<AccountAssetSymbol, number>;
export const accountAddressSchema = z.string().regex(/^0x[0-9a-f]{64}$/);
export const rawAmountSchema = z
  .string()
  .regex(/^\d+$/)
  .refine(
    (value) => value.length <= 20 && /^\d+$/.test(value) && BigInt(value) <= (1n << 64n) - 1n,
  );
const time = z.number().int().nonnegative();
export const verifiedManagerSchema = z.object({
  id: accountAddressSchema,
  owner: accountAddressSchema,
  network: z.literal('testnet'),
  packageOriginalId: accountAddressSchema,
});
export const accountManagersSchema = z.object({
  network: z.literal('testnet'),
  managers: z.array(verifiedManagerSchema),
});
export const accountWalletSchema = z.object({
  network: z.literal('testnet'),
  owner: accountAddressSchema,
  updatedAt: time,
  balances: z
    .array(
      z.object({
        symbol: z.enum(accountAssetSymbols),
        coinType: z.string().min(1),
        decimals: z.union([z.literal(6), z.literal(8), z.literal(9)]),
        raw: rawAmountSchema,
      }),
    )
    .min(3)
    .max(accountAssetSymbols.length)
    .refine(
      (rows) =>
        new Set(rows.map((row) => row.symbol)).size === rows.length &&
        ['SUI', 'DBUSDC', 'DEEP'].every((symbol) => rows.some((row) => row.symbol === symbol)) &&
        rows.every((row) => row.decimals === accountAssetDecimals[row.symbol]),
    ),
});
export const accountAmountsSchema = z.object({
  SUI: rawAmountSchema,
  DBUSDC: rawAmountSchema,
  DEEP: rawAmountSchema,
  DBUSDT: rawAmountSchema.optional(),
  WAL: rawAmountSchema.optional(),
  DBTC: rawAmountSchema.optional(),
});
export const accountPortfolioSchema = z.object({
  owner: accountAddressSchema,
  managerId: accountAddressSchema,
  updatedAt: time,
  exists: z.boolean(),
  available: accountAmountsSchema,
  locked: accountAmountsSchema,
  settled: accountAmountsSchema,
});
export const accountOrdersSchema = z.object({
  network: z.literal('testnet'),
  updatedAt: time,
  orders: z.array(
    z
      .object({
        orderId: z
          .string()
          .regex(/^\d+$/)
          .refine(
            (value) => value.length <= 39 && /^\d+$/.test(value) && BigInt(value) < 1n << 128n,
          ),
        clientOrderId: rawAmountSchema,
        managerId: accountAddressSchema,
        side: z.enum(['buy', 'sell']),
        price: rawAmountSchema,
        quantity: rawAmountSchema,
        filledQuantity: rawAmountSchema,
        remainingQuantity: rawAmountSchema,
        feeIsDeep: z.boolean(),
        statusCode: z.number().int().nonnegative(),
        expiration: rawAmountSchema,
        status: z.enum(['open', 'partially-filled', 'filled']),
      })
      .refine(
        (order) =>
          [order.filledQuantity, order.remainingQuantity, order.quantity].every(
            (value) => /^\d+$/.test(value) && value.length <= 20,
          ) &&
          BigInt(order.filledQuantity) + BigInt(order.remainingQuantity) === BigInt(order.quantity),
      ),
  ),
});
export const digestStatusSchema = z.object({
  digest: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{43,44}$/),
  owner: accountAddressSchema,
  network: z.literal('testnet'),
  status: z.enum(['confirmed', 'failed', 'unknown']),
});
