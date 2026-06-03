import i18n from '@/i18n';

/**
 * Format a pg-bigint string of US cents as a locale-aware currency string.
 *
 * BigInt math is used throughout so amounts beyond Number.MAX_SAFE_INTEGER
 * (e.g. 18-digit cent values) are represented exactly. Precision is preserved
 * because `Intl.NumberFormat.prototype.format` accepts a *string* argument and
 * processes it via `ToIntlMathematicalValue` — no Number round-trip occurs.
 *
 * The `locale` parameter defaults to the live app i18n language with an `'en'`
 * fallback, so all existing call sites automatically pick up the active locale
 * without modification. Pass an explicit locale tag to override (e.g. in tests).
 *
 * `currencyDisplay: 'narrowSymbol'` keeps the symbol as `$` rather than `US$`
 * in non-US locales, matching the "USD-only, cosmetic" intent of this formatter.
 */
export function formatUsdCents(cents: string, locale = i18n.language || 'en'): string {
  const n = BigInt(cents);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / 100n;
  const fracStr = (abs % 100n).toString().padStart(2, '0');
  // Build a full-precision decimal string from BigInt parts — no Number cast.
  // ECMA-402's `Intl.NumberFormat.format` accepts a numeric *string*
  // (`Intl.StringNumericLiteral`), which it processes via ToIntlMathematicalValue
  // with full decimal precision — no Number round-trip — so amounts beyond
  // Number.MAX_SAFE_INTEGER stay exact. We constructed `decimalStr` as a valid
  // numeric string, so the narrowing assertion to the spec's branded type is
  // sound (and far cleaner than laundering through `unknown`).
  const decimalStr = `${neg ? '-' : ''}${whole.toString()}.${fracStr}`;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
  }).format(decimalStr as Intl.StringNumericLiteral);
}
