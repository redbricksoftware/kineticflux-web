import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useVerifyToken } from '@/api/orgVault';
import { vaultTokenErrorOf } from '@/lib/vaultTokenError';

/** Asks svc whether the new token opens the vault, which also tells svc that the token arrived. `problem` says why the last answer was not a yes. */
export function useCheckNewToken(orgId: string) {
  const { t } = useTranslation('vault');
  const verifyToken = useVerifyToken(orgId);
  const [problem, setProblem] = useState<string | null>(null);

  async function verify(orgToken: string): Promise<boolean> {
    setProblem(null);
    try {
      const { valid } = await verifyToken.mutateAsync({ orgToken });
      if (!valid) setProblem(t('wizard.common.errors.canaryMismatch'));
      return valid;
    } catch (err) {
      setProblem(vaultTokenErrorOf(err, t));
      return false;
    }
  }

  return { verify, problem };
}
