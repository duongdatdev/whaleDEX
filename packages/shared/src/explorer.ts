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
