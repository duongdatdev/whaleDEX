export const actions = ['Cung cấp', 'Rút', 'Vay', 'Trả nợ'] as const;
export type EarnAction = (typeof actions)[number];
export type Asset = 'DBUSDC' | 'SUI';

// Balances use hundredths of a token throughout the demo.
export const initialPosition = {
  wallet: { DBUSDC: 25000, SUI: 10000 },
  supplied: { DBUSDC: 50000, SUI: 20000 },
  debt: 20000,
};
export type Position = typeof initialPosition;
export const suiPrice = 2.5;
export const loanToValue = 0.6;
export const liquidationThreshold = 0.75;
export const display = (value: number) =>
  value.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
export const tokens = (amount: number) => display(amount / 100);

export function available(p: Position, action: EarnAction, asset: Asset) {
  if (action === 'Cung cấp') return p.wallet[asset];
  if (action === 'Rút')
    return asset === 'DBUSDC'
      ? p.supplied.DBUSDC
      : Math.max(0, p.supplied.SUI - Math.ceil(p.debt / (suiPrice * loanToValue)));
  if (asset !== 'DBUSDC') return 0;
  if (action === 'Trả nợ') return Math.min(p.wallet.DBUSDC, p.debt);
  return Math.max(0, Math.floor(p.supplied.SUI * suiPrice * loanToValue) - p.debt);
}

export function move(p: Position, action: EarnAction, asset: Asset, amount: number): Position {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > available(p, action, asset))
    return p;
  const next = { wallet: { ...p.wallet }, supplied: { ...p.supplied }, debt: p.debt };
  const delta = action === 'Cung cấp' || action === 'Trả nợ' ? -amount : amount;
  next.wallet[asset] += delta;
  if (action === 'Vay' || action === 'Trả nợ') next.debt += delta;
  else next.supplied[asset] -= delta;
  return next;
}
