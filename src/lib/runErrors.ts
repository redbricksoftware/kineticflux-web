import type { TFunction } from 'i18next';

/**
 * Words for why a run failed before its first step; undefined if we have none. The
 * runner passes on what svc answered, as text: `svc resolve-secrets 403: {"code":…}`.
 */
export function runErrorText(error: { message?: unknown } | null | undefined, t: TFunction): string | undefined {
  return typeof error?.message === 'string' && /\bSECRET_RESERVED\b/.test(error.message)
    ? t('secretReserved', { ns: 'errors' })
    : undefined;
}
