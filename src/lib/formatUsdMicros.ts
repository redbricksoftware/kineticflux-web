/**
 * Render a micros (1e-6 USD) bigint or bigint-string as a USD display string.
 * Returns "—" for 0 / null / undefined so empty cells render cleanly.
 *
 * Uses ceil-to-2-decimal rounding: even sub-cent values are rounded up to the
 * nearest cent (e.g., $0.0001 → $0.01). This matches the universal cost-rounding
 * rule spec: meta/docs/superpowers/specs/2026-05-09-universal-cost-rounding-design.md
 *
 * All arithmetic is BigInt (like the sibling formatUsdCents) so amounts beyond
 * Number.MAX_SAFE_INTEGER keep full precision — the previous `Number(m)/10_000`
 * silently lost digits for large totals.
 */
export function formatUsdMicros(micros: bigint | string | null | undefined): string {
  if (micros === null || micros === undefined) return '—';
  const m = typeof micros === 'bigint' ? micros : BigInt(micros);
  if (m === 0n) return '—';

  // ceil-to-2-decimals entirely in BigInt: micros → cents is /10_000 (=
  // 1_000_000 / 100). Add (10_000 - 1) before the integer division to ceil.
  // Usage costs are non-negative, so we don't model a negative branch here.
  const cents = (m + 9_999n) / 10_000n;
  const dollars = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `$${dollars.toString()}.${frac}`;
}
