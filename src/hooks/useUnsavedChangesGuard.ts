import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { useTranslation } from 'react-i18next';

/**
 * Wires both `beforeunload` (refresh / tab-close) and react-router's `useBlocker`
 * (in-app navigation) to prompt the user when there are unsaved changes.
 * No-op when `active` is false.
 */
export function useUnsavedChangesGuard(active: boolean): void {
  const { t } = useTranslation('common');

  useEffect(() => {
    if (!active) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Browsers ignore custom strings on the native beforeunload dialog, so we
      // only set returnValue here; the localized copy drives the in-app confirm.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [active]);

  const blocker = useBlocker(active);
  useEffect(() => {
    if (blocker.state === 'blocked') {
      const ok = window.confirm(t('unsavedChanges.confirm'));
      if (ok) blocker.proceed();
      else blocker.reset();
    }
  }, [blocker, t]);
}
