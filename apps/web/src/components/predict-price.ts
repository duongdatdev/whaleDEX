const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 4,
});

const reviewDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 8,
});

export function formatReviewPrice(value: number) {
  return reviewDollars.format(value);
}

// Price feeds use dollars. Only the SDK slippage settings are in whole cents.
export function formatPredictPrice(value: number | null | undefined) {
  return value == null ? '—' : dollars.format(value);
}
