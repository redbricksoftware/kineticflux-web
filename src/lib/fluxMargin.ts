/**
 * Pure client-side Flux Credit margin helper.
 *
 * DUPLICATES token-svc's `marginFor` / `creditsChargedMicro` math
 * (`token-svc/src/credit/services/credit-conversion.service.ts`) so the
 * PLATFORM_ADMIN rate-authoring screen (Task 18b) can recompute per-column
 * cost/margin/band live as the admin edits the four *PerCredit inputs,
 * without a network round-trip on every keystroke. `web/` cannot import
 * `@kineticflux/runner` or `token-svc` (see CLAUDE.md), so this is a
 * deliberate, tested duplication — NOT the source of truth. The server
 * (`MarginReadoutDTO` via `useMarginReadout`) stays authoritative at publish
 * time; this helper only drives the live preview.
 *
 * Keep in lockstep with token-svc's `credit-conversion.service.ts` — if that
 * formula changes, mirror the change here too.
 */

/** "1 credit buys N tokens of each type" — a tier's per-token-type rate. */
export interface RateCard {
  inPerCredit: number;
  outPerCredit: number;
  cacheReadPerCredit: number;
  cacheWritePerCredit: number;
}

/** Provider model price, in micro-cents per token, for each token type. */
export interface ModelPrice {
  inputMicroCentsPerToken: number;
  outputMicroCentsPerToken: number;
  cacheReadMicroCentsPerToken: number;
  cacheWriteMicroCentsPerToken: number;
}

/** A token-usage mix (e.g. the reference mix used for the single blended margin readout). */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** Red/amber/green band for a single column's margin, per §7 of the credit-core spec. */
export type Band = 'red' | 'amber' | 'green';

/** Per-token-type provider cost, in micro-cents, of buying exactly 1 credit at the current rate + price. */
export interface CostPerCreditMicroCents {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** Per-token-type margin, in basis points, of the current rate vs. the credit peg. */
export interface PerTypeMarginBps {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/**
 * Representative mix for the single blended margin readout (5:1 in:out,
 * modest cache) — mirrors token-svc's `DEFAULT_REFERENCE_MIX` exactly.
 */
export const DEFAULT_REFERENCE_MIX: TokenUsage = {
  inputTokens: 5000,
  outputTokens: 1000,
  cacheReadTokens: 2000,
  cacheWriteTokens: 500,
};

/** 1 Flux Credit = 1_000_000 micro-credits (exact summation, mirrors bigint micro-cents). */
const MICRO_CREDITS_PER_CREDIT = 1_000_000n;

const BPS = 10_000;

/** Margin >3x the peg is treated as a likely fat-finger, regardless of the floor. */
const FAT_FINGER_MARGIN_BPS = 30_000;

/** Round-half-up integer division for non-negative bigints (mirrors token-svc's `roundDiv`). */
function roundDiv(numer: bigint, denom: bigint): bigint {
  if (denom <= 0n) throw new Error('roundDiv denominator must be positive');
  if (numer < 0n) throw new Error('roundDiv expects non-negative numerator');
  return (numer + denom / 2n) / denom;
}

/**
 * `credits = in/inPerCredit + out/outPerCredit + cacheRead/cacheReadPerCredit + cacheWrite/cacheWritePerCredit`,
 * computed in micro-credits and rounded ONCE at the end (no per-type rounding
 * drift) — mirrors token-svc's `creditsChargedMicro` exactly.
 */
function creditsChargedMicro(usage: TokenUsage, rate: RateCard): bigint {
  const terms: Array<[bigint, bigint]> = [
    [BigInt(Math.trunc(usage.inputTokens)), BigInt(rate.inPerCredit)],
    [BigInt(Math.trunc(usage.outputTokens)), BigInt(rate.outPerCredit)],
    [BigInt(Math.trunc(usage.cacheReadTokens)), BigInt(rate.cacheReadPerCredit)],
    [BigInt(Math.trunc(usage.cacheWriteTokens)), BigInt(rate.cacheWritePerCredit)],
  ];
  for (const [tokens, perCredit] of terms) {
    if (perCredit <= 0n) throw new Error('perCredit rate must be positive');
    if (tokens < 0n) throw new Error('token counts must be non-negative');
  }
  // Common denominator = product of the four perCredit rates; sum exact rationals, then round once.
  const denom = terms.reduce((acc, [, perCredit]) => acc * perCredit, 1n);
  let numer = 0n;
  for (const [tokens, perCredit] of terms) numer += tokens * MICRO_CREDITS_PER_CREDIT * (denom / perCredit);
  return roundDiv(numer, denom);
}

/** Per-token-type provider cost, in micro-cents, of buying 1 credit at `rate` against `price`. */
export function costPerCreditMicroCents(rate: RateCard, price: ModelPrice): CostPerCreditMicroCents {
  return {
    input: rate.inPerCredit * price.inputMicroCentsPerToken,
    output: rate.outPerCredit * price.outputMicroCentsPerToken,
    cacheRead: rate.cacheReadPerCredit * price.cacheReadMicroCentsPerToken,
    cacheWrite: rate.cacheWritePerCredit * price.cacheWriteMicroCentsPerToken,
  };
}

function marginBpsFor(creditValueMicroCents: number, costMicroCents: number): number {
  // A zero-or-negative cost column is "free" — treat it as unbounded margin
  // rather than dividing by zero (mirrors token-svc's marginBps).
  return costMicroCents <= 0 ? Number.MAX_SAFE_INTEGER : Math.round((creditValueMicroCents / costMicroCents) * BPS);
}

/** Per-token-type margin, in basis points, of `rate` vs. `price` at the given peg. */
export function perTypeMarginBps(rate: RateCard, price: ModelPrice, creditValueMicroCents: number): PerTypeMarginBps {
  const cost = costPerCreditMicroCents(rate, price);
  return {
    input: marginBpsFor(creditValueMicroCents, cost.input),
    output: marginBpsFor(creditValueMicroCents, cost.output),
    cacheRead: marginBpsFor(creditValueMicroCents, cost.cacheRead),
    cacheWrite: marginBpsFor(creditValueMicroCents, cost.cacheWrite),
  };
}

/**
 * The single blended margin across all four token types, in basis points,
 * evaluated over `referenceMix` — revenue (credits charged at the peg) over
 * actual provider cost. Mirrors token-svc's `marginFor`'s blended component.
 */
export function blendedMarginBps(
  rate: RateCard,
  price: ModelPrice,
  creditValueMicroCents: number,
  referenceMix: TokenUsage = DEFAULT_REFERENCE_MIX,
): number {
  const creditsMicro = creditsChargedMicro(referenceMix, rate);
  const revenueMicroCents = Number(
    (creditsMicro * BigInt(Math.trunc(creditValueMicroCents))) / MICRO_CREDITS_PER_CREDIT,
  );
  const costMicroCents =
    referenceMix.inputTokens * price.inputMicroCentsPerToken +
    referenceMix.outputTokens * price.outputMicroCentsPerToken +
    referenceMix.cacheReadTokens * price.cacheReadMicroCentsPerToken +
    referenceMix.cacheWriteTokens * price.cacheWriteMicroCentsPerToken;
  return costMicroCents <= 0 ? Number.MAX_SAFE_INTEGER : Math.round((revenueMicroCents / costMicroCents) * BPS);
}

/**
 * Red/amber/green band for a single column.
 *   - RED:   `costMicroCents > creditValueMicroCents` — margin < 1x, losing money on this column.
 *   - AMBER: margin below the floor, OR margin > 3x (likely a fat-finger).
 *   - GREEN: floor <= margin <= 3x.
 */
export function bandFor(
  marginBps: number,
  costMicroCents: number,
  creditValueMicroCents: number,
  marginFloorBps: number,
): Band {
  if (costMicroCents > creditValueMicroCents) return 'red';
  if (marginBps < marginFloorBps || marginBps > FAT_FINGER_MARGIN_BPS) return 'amber';
  return 'green';
}
