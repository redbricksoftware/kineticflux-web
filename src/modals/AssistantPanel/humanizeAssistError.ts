import type { TFunction } from 'i18next';

/**
 * Returns a user-friendly description for a known assist error code.
 * Unknown codes fall back to a generic "Assistant error: <code>" string.
 * The raw code is still displayed as a secondary debug line by the callers.
 *
 * Accepts a `t` function so the messages are localized — callers must pass
 * `t` from their `useTranslation('assist')` call.
 */
export function humanizeAssistError(code: string, t: TFunction): string {
  const key = `error.${code}` as const;
  const localized = t(key, { defaultValue: '' }) as string;
  if (localized) return localized;
  return t('error.generic', { code });
}

/**
 * Same lookup for NON-fatal `warning` stream frames, under the `warning.*` key
 * space. Kept separate from the error table so a code that means one thing as a
 * warning and another as an error can never collide.
 */
export function humanizeAssistWarning(code: string, t: TFunction): string {
  const key = `warning.${code}` as const;
  const localized = t(key, { defaultValue: '' }) as string;
  if (localized) return localized;
  return t('warning.generic', { code });
}
