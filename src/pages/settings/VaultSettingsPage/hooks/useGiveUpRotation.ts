import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { useCancelRotation } from '@/api/orgVault';
import { httpStatusOf, messageFor, serverMessageOf } from '@/lib/httpError';
import { vaultTokenErrorOf } from '@/lib/vaultTokenError';
import { useAlertStore } from '@/stores/alertStore';

export const codeOf = (err: unknown) => (isAxiosError(err) ? (err.response?.data as { code?: string } | undefined)?.code : undefined);

/** Gives up a rotation that has not begun to encrypt. `error` says why the last attempt did not. */
export function useGiveUpRotation(orgId: string) {
  const { t } = useTranslation('vault');
  const cancel = useCancelRotation(orgId);
  const [error, setError] = useState<string | null>(null);

  function problemOf(err: unknown): string | null {
    if (httpStatusOf(err) === 422) return t('wizard.common.errors.canaryMismatch');
    if (httpStatusOf(err) !== 409) return vaultTokenErrorOf(err, t);
    if (codeOf(err) === 'ROTATION_NEEDS_NEW_TOKEN') return t('wizard.giveUp.tooLate');
    const message = serverMessageOf(err);
    if (message === 'NO_ROTATION_IN_PROGRESS') return null; // as wanted
    return message === 'ROTATION_IN_PROGRESS' ? t('wizard.common.errors.rotationInProgress') : messageFor(err, t);
  }

  /** Gives the reason if a rotation is left. */
  async function giveUp(currentToken: string): Promise<string | null> {
    setError(null);
    try {
      await cancel.mutateAsync({ currentToken });
    } catch (err) {
      const problem = problemOf(err);
      setError(problem);
      if (problem) return problem;
    }
    useAlertStore.getState().push({ variant: 'success', title: t('wizard.giveUp.toast.success') });
    return null;
  }

  return { giveUp, error, isPending: cancel.isPending };
}
