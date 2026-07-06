/**
 * Render a micro-cents integer (1 micro-cent = 1e-6 cent = 1e-8 USD — see
 * `fluxMargin.ts`'s unit doc comment) as a USD string with 4 decimal places.
 *
 * The per-credit costs this renders are deliberately sub-cent (the worked
 * example in the credit-core spec targets $0.0066/credit), so the 2-decimal
 * `formatUsdCents`/`formatUsdMicros` helpers elsewhere in `src/lib` would
 * round every value to "$0.01" and hide the exact figure the admin needs to
 * eyeball against the peg. Plain `Number` math (not BigInt) is fine here —
 * these are small per-token-type figures, never the astronomical aggregates
 * `formatUsdCents` guards against.
 */
export function formatMicroCentsUsd(microCents: number): string {
  return `$${(microCents / 1e8).toFixed(4)}`;
}
