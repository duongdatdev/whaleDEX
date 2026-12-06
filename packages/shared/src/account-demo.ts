import { z } from 'zod';
const amount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const positive = amount.positive().max(1000000000);
const account = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(32),
  balance: amount,
});
const stakingEntry = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  action: z.enum(['Ủy quyền', 'Hủy ủy quyền']),
  amount: positive,
  time: z.number().int().positive(),
});
const earnEntry = z.object({
  id: z.uuid(),
  action: z.enum(['Cung cấp', 'Rút', 'Vay', 'Trả nợ']),
  asset: z.enum(['SUI', 'DBUSDC']),
  amount: positive,
  time: z.iso.datetime(),
});
const mode = z.literal('demo');
const unit = z.literal('hundredths');
export const demoSubaccountsSchema = z.object({
  mode,
  unit,
  accounts: z.array(account).min(2).max(20),
});
export const demoStakingSchema = z.object({
  mode,
  unit,
  wallet: amount,
  stakes: z.array(amount).length(2),
  entries: z.array(stakingEntry),
});
export const demoEarnPositionSchema = z.object({
  wallet: z.object({ SUI: amount, DBUSDC: amount }),
  supplied: z.object({ SUI: amount, DBUSDC: amount }),
  debt: amount,
});
export const demoEarnSchema = z.object({
  mode,
  unit,
  position: demoEarnPositionSchema,
  entries: z.array(earnEntry),
});
export const demoValidatorsSchema = z.object({
  mode,
  source: z.literal('sandbox fixtures'),
  validators: z
    .array(
      z.object({
        id: z.enum(['validator-a', 'validator-b']),
        name: z.string(),
        stake: amount,
        uptime: z.string(),
        apr: z.string(),
        commission: z.string(),
      }),
    )
    .length(2),
});
export const demoEarnMarketsSchema = z.object({
  mode,
  source: z.literal('sandbox fixtures'),
  unit,
  markets: z
    .array(
      z.object({
        asset: z.enum(['SUI', 'DBUSDC']),
        price: z.number().positive(),
        supplyApy: z.number().nonnegative(),
        borrowApy: z.number().nonnegative().optional(),
        borrowEnabled: z.boolean(),
      }),
    )
    .length(2),
  loanToValue: z.number().min(0).max(1),
  liquidationThreshold: z.number().min(0).max(1),
});
export function accountDemoResponseSchema(path: string, method = 'GET'): z.ZodType | undefined {
  if (method === 'GET')
    switch (path) {
      case 'subaccounts':
        return demoSubaccountsSchema;
      case 'staking/positions':
        return demoStakingSchema;
      case 'staking/validators':
        return demoValidatorsSchema;
      case 'earn/positions':
        return demoEarnSchema;
      case 'earn/markets':
        return demoEarnMarketsSchema;
      case 'staking/history':
        return z.object({
          mode,
          entries: z.array(stakingEntry).max(100),
          bounds: z.object({ limit: z.literal(100), mayBeTruncated: z.boolean() }),
        });
    }
  if (method === 'POST')
    switch (path) {
      case 'subaccounts':
        return z.object({ mode, account });
      case 'subaccounts/transfers':
        return z.object({ mode, accounts: z.array(account) });
      case 'staking/operations':
        return z.object({ mode, entry: stakingEntry });
      case 'earn/operations':
        return z.object({ mode, entry: earnEntry });
    }
  return undefined;
}
