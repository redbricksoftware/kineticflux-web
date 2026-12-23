import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isRefusal } from '@/lib/httpError';
import { fieldsAreSaved, useKeptAfterRefusal, useUnsavedWork } from '@/lib/unsavedWork';
import { SavingRefusedContext } from './saving-refused';
import { RetryBanner } from './query-states';

/** `useUnsavedWork` for a component that returns early, or has the work in only one of its branches. */
export function UnsavedWork({ active = true }: { active?: boolean }) {
  useUnsavedWork(active);
  return null;
}

/** In a form that knows whether it has unsaved changes. Once it has none, no field in the element around this has. */
export function UnsavedForm({ active }: { active: boolean }) {
  useUnsavedWork(active);
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = marker.current?.parentElement;
    if (!active && form) fieldsAreSaved(form);
  }, [active]);
  return <span ref={marker} hidden />;
}

/** Around a form with what a query gave: nothing in it can be saved once svc refuses that query. */
export function EditsOf({ query, children }: { query: { error: unknown }; children: ReactNode }) {
  const isRefused = useContext(SavingRefusedContext);
  return <SavingRefusedContext.Provider value={isRefused || isRefusal(query.error)}>{children}</SavingRefusedContext.Provider>;
}

/** Says why what was typed is still there, and cannot be saved. In the shell, and in each dialog with a form. */
export function RefusedBanner() {
  const { t } = useTranslation('common');
  const kept = useKeptAfterRefusal();
  const [isFetching, setIsFetching] = useState(false);
  if (kept.size === 0) return null;
  const refetch = async () => {
    setIsFetching(true);
    await Promise.allSettled([...kept].map((entry) => entry.retry()));
    setIsFetching(false);
  };
  return <RetryBanner query={{ data: undefined, isError: true, isFetching, refetch }}>{t('queryState.refusedWithWork')}</RetryBanner>;
}
