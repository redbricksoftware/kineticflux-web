/**
 * Format a pg-bigint string of US cents as "$X.XX" with thousands separators.
 * BigInt math throughout to support amounts beyond Number.MAX_SAFE_INTEGER.
 */
export function formatUsdCents(cents: string): string {
  const n = BigInt(cents);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / 100n;
  const frac = abs % 100n;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fracStr = frac.toString().padStart(2, '0');
  return `${neg ? '-' : ''}$${wholeStr}.${fracStr}`;
}
