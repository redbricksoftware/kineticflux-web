import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { useTranslation } from 'react-i18next';
import { isAnswered, useBeforeUnloadGuard } from '@/hooks/useUnsavedChangesGuard';

/**
 * Wires both `beforeunload` (refresh / tab-close) and react-router's `useBlocker`
 * (in-app navigation) to prompt the user when there are unsaved template changes.
 * No-op when `dirty` is false.
 */
export function useUnloadGuard(dirty: boolean): void {
  const { t } = useTranslation('common');

  useBeforeUnloadGuard(dirty, t('unsavedChanges.confirm'));

  const blocker = useBlocker(() => dirty && !isAnswered());
  useEffect(() => {
    if (blocker.state === 'blocked') {
      const ok = window.confirm(t('unsavedChanges.confirm'));
      if (ok) blocker.proceed();
      else blocker.reset();
    }
  }, [blocker, t]);
}
