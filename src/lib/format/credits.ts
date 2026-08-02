import i18n from '@/i18n';

/** 1 credit = 1e6 micro-credits (the unit every `*_credits_micro` column uses). */
const MICRO_PER_CREDIT = 1_000_000n;

/**
 * Parse a micro-credit bigint string exactly, yielding 0n for anything that is
 * absent or not a bigint literal.
 *
 * The credit fields on the usage DTOs are OPTIONAL — an org (or a proxy) still
 * on the pre-credit aggregation omits them entirely — so every reader has to
 * cope with `undefined` without taking the page down. `BigInt()` throws on a
 * non-numeric string, and a `SyntaxError` thrown inside a `useMemo` unmounts
 * the whole dashboard, so the parse is guarded rather than optimistic.
 */
function parseMicro(value: string | null | undefined): bigint {
  if (value == null || value === '') return 0n;
  try {
    return BigInt(value);
  } catch {
    return 0n;
  }
}

/**
 * Exact sum of micro-credit bigint strings, returned as a micro-credit string.
 *
 * Summing through `Number` loses precision above 2^53, which micro-credits
 * reach at ~9e9 credits — well inside an enterprise org's annual total. Web
 * `f99e0970` fixed exactly this float-narrowing class in `CreditMeter`.
 */
export function sumCreditsMicro(values: Iterable<string | null | undefined>): string {
  let total = 0n;
  for (const v of values) total += parseMicro(v);
  return total.toString();
}

/**
 * Micro-credits -> locale-formatted credits, exact at any magnitude.
 *
 * The decimal string is built from BigInt parts and handed to
 * `Intl.NumberFormat.format`, which accepts a numeric *string*
 * (`Intl.StringNumericLiteral`) and processes it with full decimal precision —
 * no Number round-trip. Display is rounded to `maximumFractionDigits`; the
 * INPUT is never rounded, so large totals stay exact.
 */
export function formatCreditsMicro(
  micro: string | null | undefined,
  locale = i18n.language || 'en',
  maximumFractionDigits = 2,
): string {
  const n = parseMicro(micro);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / MICRO_PER_CREDIT;
  const frac = (abs % MICRO_PER_CREDIT).toString().padStart(6, '0');
  const decimalStr = `${neg ? '-' : ''}${whole.toString()}.${frac}`;
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(
    decimalStr as Intl.StringNumericLiteral,
  );
}

/**
 * Whole-credit bigint string -> locale-formatted integer, exact at any
 * magnitude (`Intl.NumberFormat` takes a BigInt directly). For the policy
 * fields that are denominated in whole credits, not micro-credits.
 */
export function formatCredits(
  value: string | null | undefined,
  locale = i18n.language || 'en',
): string {
  return new Intl.NumberFormat(locale).format(parseMicro(value));
}

/**
 * Micro-credits -> a plain number of credits, for PLOTTING ONLY.
 *
 * Chart geometry is float math and a pixel is far coarser than 2^-53, so the
 * narrowing is harmless there. Never route a figure the user reads as an exact
 * credit count through this — that is `formatCreditsMicro`.
 */
export function creditsMicroToNumber(micro: string | null | undefined): number {
  return Number(parseMicro(micro)) / 1_000_000;
}

/** Whole credits -> micro-credits, exact. Used to compare a policy cap
 * (whole credits) against an aggregated spend figure (micro-credits). */
export function creditsToMicro(credits: string | null | undefined): string {
  return (parseMicro(credits) * MICRO_PER_CREDIT).toString();
}
