/**
 * Render a micros (1e-6 USD) bigint or bigint-string as a USD display string.
 * Returns "—" for 0 / null / undefined so empty cells render cleanly.
 *
 * - amounts >= $1.00 round to 2 decimals (e.g., "$1.23", "$10.42")
 * - amounts <  $1.00 render to 4 decimals (e.g., "$0.4231", "$0.0001")
 *
 * Spec: meta/docs/superpowers/specs/2026-05-21-agent-runtime-cache-tokens-and-post-run-cost-design.md §7.1
 */
export function formatUsdMicros(micros: bigint | string | null | undefined): string {
  if (micros === null || micros === undefined) return '—';
  const m = typeof micros === 'bigint' ? micros : BigInt(micros);
  if (m === 0n) return '—';

  const dollars = Number(m) / 1_000_000;
  // >= $1.00 (1_000_000 micros): round to 2 decimal places
  // < $1.00: render to 4 decimal places to preserve sub-cent precision
  if (m >= 1_000_000n || m <= -1_000_000n) {
    return `$${dollars.toFixed(2)}`;
  }
  return `$${dollars.toFixed(4)}`;
}
