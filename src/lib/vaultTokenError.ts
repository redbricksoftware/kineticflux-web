import type { TFunction } from 'i18next';
import { httpStatusOf, messageFor } from '@/lib/httpError';

/** Why svc could not say whether a token opens the vault. A wrong token is no error: svc answers { valid: false }. */
export function vaultTokenErrorOf(err: unknown, t: TFunction): string {
  const status = httpStatusOf(err);
  if (status === 400) return t('wizard.common.errors.tokenLength', { ns: 'vault' }); // svc looks at nothing but the length before the token itself
  if (status === 429) return t('wizard.common.errors.tooManyAttempts', { ns: 'vault' });
  if (status !== undefined && status < 500) return messageFor(err, t);
  return t('wizard.common.errors.notChecked', { ns: 'vault' });
}
