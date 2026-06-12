import { useEffect, useRef } from 'react';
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
  // web-12-F1: guard against re-entrancy. useBlocker() returns a fresh object
  // reference on every render, so the effect fires again whenever the parent
  // re-renders while the blocker is still 'blocked'. Without this flag a
  // second synchronous window.confirm() would stack on top of the first if React
  // re-renders between the block event and the user's confirm/cancel choice.
  const confirmingRef = useRef(false);
  useEffect(() => {
    if (blocker.state !== 'blocked' || confirmingRef.current) return;
    confirmingRef.current = true;
    // window.confirm is intentional: useBlocker requires a synchronous
    // proceed/reset decision. A custom modal would need deferred state
    // that keeps the blocker alive — not yet stable in react-router.
    // Track as future improvement once useBlocker's async-confirm API
    // stabilises. The string correctly passes through t() (i18n-compliant).
    const ok = window.confirm(t('unsavedChanges.confirm'));
    confirmingRef.current = false;
    if (ok) blocker.proceed();
    else blocker.reset();
  }, [blocker, t]);
}
