import { z } from 'zod';
export const checkpointNumberSchema = z
  .string()
  .regex(/^\d{1,20}$/)
  .refine((value) => BigInt(value) <= 18446744073709551615n);
export const transactionDigestSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{43,44}$/);
export const explorerCheckpointSchema = z.object({
  sequence: checkpointNumberSchema,
  digest: transactionDigestSchema,
  time: z.number().int().positive(),
  transactions: z.array(transactionDigestSchema).max(50),
  truncated: z.boolean(),
});
export const explorerCheckpointsResponseSchema = z.object({
  network: z.literal('testnet'),
  scope: z.literal('recent-checkpoints'),
  checkpoints: z.array(explorerCheckpointSchema).max(5),
});
export const explorerAddressSchema = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
export const explorerTransactionSchema = z.object({
  digest: transactionDigestSchema,
  checkpoint: checkpointNumberSchema.nullable(),
  sender: explorerAddressSchema.nullable(),
  time: z.number().int().positive().nullable(),
  status: z.enum(['success', 'failure', 'unknown']),
});
export const explorerWalletSchema = z.object({
  address: explorerAddressSchema,
  scope: z.literal('wallet-balances-only'),
  balances: z
    .array(z.object({ coinType: z.string().min(1), balance: z.string().regex(/^\d+$/) }))
    .max(20),
  hasMore: z.boolean(),
});
