import { z } from 'zod';
export const accountHistoryMarketSchema = z.enum(['SUI_DBUSDC', 'DEEP_SUI']);
export type AccountHistoryMarket = z.infer<typeof accountHistoryMarketSchema>;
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
        symbol: z.enum(['SUI', 'DBUSDC', 'DEEP']),
        coinType: z.string().min(1),
        decimals: z.union([z.literal(6), z.literal(9)]),
        raw: rawAmountSchema,
      }),
    )
    .length(3)
    .refine(
      (rows) =>
        new Set(rows.map((row) => row.symbol)).size === 3 &&
        rows.every((row) => row.decimals === (row.symbol === 'SUI' ? 9 : 6)),
    ),
});
export const accountAmountsSchema = z.object({
  SUI: rawAmountSchema,
  DBUSDC: rawAmountSchema,
  DEEP: rawAmountSchema,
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
