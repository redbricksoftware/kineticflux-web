import i18n from './index';

/**
 * Format a Date using the current locale — includes time component.
 * Components call this formatter rather than instantiating Intl objects directly.
 */
export function formatDate(date: Date, locale = i18n.language): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Format an ISO date string to a date-only display (no time).
 * Matches the contract of the local formatDate helpers spread across pages:
 * "Nov 15, 2024" style, using the browser locale when i18n language is
 * unavailable (undefined locale falls back to navigator.language in Intl).
 * Returns a fallback string for null/invalid input.
 */
export function formatDateOnly(iso: string | null | undefined, locale = i18n.language): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale || undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Format a number using the current locale.
 * Components call this formatter rather than instantiating Intl objects directly.
 */
export function formatNumber(n: number, locale = i18n.language): string {
  return new Intl.NumberFormat(locale).format(n);
}

/**
 * Format a per-MTok price for display. Accepts the numeric string we get from
 * svc (e.g. "15.000000") or a number. Renders 2 fractional digits for prices
 * >= $0.01 and up to 4 fractional digits for sub-cent prices like "0.000050".
 * The caller is responsible for the currency symbol; this returns the bare
 * number formatted for the current locale.
 */
export function formatPricePerMTok(price: string | number, locale = i18n.language): string {
  const n = typeof price === 'string' ? Number(price) : price;
  if (!Number.isFinite(n)) return String(price);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: n < 0.01 ? 4 : 2,
  }).format(n);
}
