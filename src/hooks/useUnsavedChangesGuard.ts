import { useCallback, useEffect, useRef } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useUnsavedWork } from '@/lib/unsavedWork';

/** What would be lost if the page were loaded anew now: the question to ask before that. */
const unsaved = new Map<symbol, string>();

/** For whoever is about to end the session on purpose, which loads the page anew. False: stay. */
export function confirmLeaving(): boolean {
  const question = [...unsaved.values()].at(-1);
  return question === undefined || window.confirm(question);
}

/**
 * While `active`, the browser asks before the page is reloaded or closed, and
 * `confirmLeaving` asks `question`. What is on the page stays after a refusal, as for every `useUnsavedWork`.
 */
export function useBeforeUnloadGuard(active: boolean, question: string): void {
  useUnsavedWork(active);
  useEffect(() => {
    if (!active) return;
    const id = Symbol();
    unsaved.set(id, question);
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // browsers show their own words, not ours
    };
    window.addEventListener('beforeunload', handler);
    return () => {
      unsaved.delete(id);
      window.removeEventListener('beforeunload', handler);
    };
  }, [active, question]);
}

let answered = false;
/** Whether the question was answered already, for a blocker other than that of `useUnsavedChangesGuard`. */
export const isAnswered = (): boolean => answered;

/**
 * Leaves the page without the question of `useUnsavedChangesGuard`, for a dialog that asked it
 * already. The guard learns only with the next render that nothing is unsaved any more.
 */
export function leaveWithoutAsking(navigate: () => void): void {
  answered = true;
  try {
    navigate(); // the router asks its blockers before this returns
  } finally {
    answered = false;
  }
}

/**
 * Wires both `beforeunload` (refresh / tab-close) and react-router's `useBlocker`
 * (in-app navigation) to prompt the user when there are unsaved changes.
 * No-op when `active` is false. `question`: what else than unsaved changes is lost.
 */
export function useUnsavedChangesGuard(active: boolean, question?: string): void {
  const { t } = useTranslation('common');
  const ask = question ?? t('unsavedChanges.confirm');

  useBeforeUnloadGuard(active, ask);

  // Another query string is still this page: `?run=` of the canvas loses nothing (web-013-03).
  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) => active && !answered && currentLocation.pathname !== nextLocation.pathname,
      [active],
    ),
  );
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
    const ok = window.confirm(ask);
    confirmingRef.current = false;
    if (ok) blocker.proceed();
    else blocker.reset();
  }, [blocker, ask]);
}
