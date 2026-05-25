/**
 * Render a micros (1e-6 USD) bigint or bigint-string as a USD display string.
 * Returns "—" for 0 / null / undefined so empty cells render cleanly.
 *
 * Uses ceil-to-2-decimal rounding: even sub-cent values are rounded up to the
 * nearest cent (e.g., $0.0001 → $0.01). This matches the universal cost-rounding
 * rule spec: meta/docs/superpowers/specs/2026-05-09-universal-cost-rounding-design.md
 */
export function formatUsdMicros(micros: bigint | string | null | undefined): string {
  if (micros === null || micros === undefined) return '—';
  const m = typeof micros === 'bigint' ? micros : BigInt(micros);
  if (m === 0n) return '—';

  // ceil-to-2 decimals: divide by 10_000 (= 1_000_000 / 100) then ceil, then divide by 100
  const cents = Math.ceil(Number(m) / 10_000);
  return `$${(cents / 100).toFixed(2)}`;
}
