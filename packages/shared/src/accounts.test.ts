import { it, expect } from 'vitest';
import { accountWalletSchema, rawAmountSchema } from './accounts.js';
it('accepts exact integer raw units and rejects lossy or overflowing values', () => {
  expect(rawAmountSchema.parse('9007199254740993')).toBe('9007199254740993');
  for (const value of ['1.5', '-1', '18446744073709551616'])
    expect(rawAmountSchema.safeParse(value).success).toBe(false);
});
it('requires each allowlisted symbol once with the correct decimals', () => {
  const wallet = {
    network: 'testnet',
    owner: '0x' + '1'.repeat(64),
    updatedAt: 1,
    balances: ['SUI', 'DBUSDC', 'DEEP'].map((symbol) => ({
      symbol,
      coinType: 'coin',
      decimals: symbol === 'SUI' ? 9 : 6,
      raw: '0',
    })),
  };
  expect(accountWalletSchema.safeParse(wallet).success).toBe(true);
  wallet.balances[0]!.decimals = 6;
  expect(accountWalletSchema.safeParse(wallet).success).toBe(false);
});
