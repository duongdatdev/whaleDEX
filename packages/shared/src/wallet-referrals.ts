import { z } from 'zod';

export const walletReferralsSchema = z.object({
  mode: z.literal('wallet'),
  inviteCode: z
    .string()
    .regex(/^[A-Z0-9]{10}$/)
    .nullable(),
  referredBy: z
    .string()
    .regex(/^[A-Z0-9]{10}$/)
    .nullable(),
  referralCount: z.number().int().nonnegative(),
  canRedeem: z.boolean(),
});
export type WalletReferrals = z.infer<typeof walletReferralsSchema>;
