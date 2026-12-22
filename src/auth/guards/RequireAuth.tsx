import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { useTokenRefresh } from '@/auth/useTokenRefresh';
import { Heading, Text, SecondaryButton } from '@/components/ui';

/** svc allows 10 refreshes a minute for one address, and other tabs and people may be behind it. */
const RETRY_PAUSE_MS = 10_000;

/** Asks for the session again when the connection or the person is back. An event during the pause counts after it. */
function useRetryWhenBack(): void {
  useEffect(() => {
    let lastTry = Date.now(); // the one that led here
    let timer: ReturnType<typeof setTimeout> | undefined;
    const retry = () => {
      if (timer !== undefined || document.visibilityState === 'hidden') return;
      timer = setTimeout(() => {
        timer = undefined;
        lastTry = Date.now();
        void useAuthStore.getState().rehydrate();
      }, Math.max(0, lastTry + RETRY_PAUSE_MS - Date.now()));
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, []);
}

// RES-WEB-1: rehydrate() (authStore.ts) now distinguishes "refresh cookie is
// genuinely invalid" (401/403 → isAuthenticated stays false, dbUnavailable
// stays/becomes false) from "backing store is unreachable" (5xx/network/decode
// → isAuthenticated stays false, dbUnavailable becomes true). Without this
// branch, the outage case fell through to the same <Navigate to="/login">
// below — a validly-authenticated user reloading during an svc outage saw an
// indistinguishable "you were logged out" bounce. Gated on `!isAuthenticated`
// so a MID-SESSION proactive-refresh outage (useTokenRefresh sets
// dbUnavailable while the user is still authenticated on their not-yet-expired
// token) never interrupts an already-authenticated user.
function SessionUnavailable() {
  const { t } = useTranslation('auth');
  useRetryWhenBack();
  return (
    <div
      role="alert"
      className="flex min-h-screen flex-col items-center justify-center gap-3 bg-muted p-8 text-center"
    >
      <Heading>{t('sessionUnavailable.title')}</Heading>
      <Text className="max-w-prose">{t('sessionUnavailable.body')}</Text>
      <SecondaryButton type="button" className="mt-2" onClick={() => window.location.reload()}>
        {t('sessionUnavailable.reload')}
      </SecondaryButton>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const dbUnavailable = useAuthStore((s) => s.dbUnavailable);
  const location = useLocation();
  useTokenRefresh();

  if (!isAuthenticated && dbUnavailable) {
    return <SessionUnavailable />;
  }
  if (!isAuthenticated) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return <>{children}</>;
}
