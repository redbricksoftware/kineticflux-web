import i18n from './index';

/**
 * Format a Date using the current locale.
 * Components call this formatter rather than instantiating Intl objects directly.
 */
export function formatDate(date: Date, locale = i18n.language): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Format a number using the current locale.
 * Components call this formatter rather than instantiating Intl objects directly.
 */
export function formatNumber(n: number, locale = i18n.language): string {
  return new Intl.NumberFormat(locale).format(n);
}
