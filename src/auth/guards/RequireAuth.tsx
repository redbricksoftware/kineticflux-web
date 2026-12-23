import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { takeSessionOfOtherTab, useAuthStore } from '@/auth/authStore';
import { useTokenRefresh } from '@/auth/useTokenRefresh';
import { Heading, Text, SecondaryButton } from '@/components/ui';

/** svc allows 10 refreshes a minute for one address, and other tabs and people may be behind it. */
const RETRY_PAUSE_MS = 10_000;

/**
 * Asks for the session again when the connection or the person is back. An event
 * during the pause counts after it. The pause is one for all tabs: each tells the
 * others of its try, and those that wait for the same moment share one request
 * (refreshOnceAcrossTabs). When any tab gets the session, all have it.
 */
function useRetryWhenBack(): void {
  useEffect(() => {
    let lastTry = Date.now(); // the one that led here
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stopListening = takeSessionOfOtherTab();
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kf-session-retry');
    if (channel) channel.onmessage = () => { lastTry = Date.now(); };
    const wait = () => {
      timer = setTimeout(() => {
        timer = undefined;
        if (Date.now() < lastTry + RETRY_PAUSE_MS) {
          wait(); // another tab tried meanwhile
          return;
        }
        lastTry = Date.now();
        channel?.postMessage('tried');
        void useAuthStore.getState().rehydrate();
      }, Math.max(0, lastTry + RETRY_PAUSE_MS - Date.now()));
    };
    const retry = () => {
      if (timer === undefined && document.visibilityState !== 'hidden') wait();
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      clearTimeout(timer);
      stopListening();
      channel?.close();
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
