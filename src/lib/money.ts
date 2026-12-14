/**
 * "₦25,000", "$1,200.50", "KSh 3,000" — an amount in a trip's currency.
 * Falls back to "NGN 25,000" where the runtime lacks currency formatting.
 */
export function formatMoney(amount: number | null | undefined, currency = 'USD'): string {
  const n = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString()}`;
  }
}
