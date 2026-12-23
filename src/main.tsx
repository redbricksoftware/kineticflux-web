import i18n, { initI18n } from '@/i18n';
import { installI18nPreload } from '@/i18n/preload';
import { followLanguageOfUser } from '@/i18n/userLanguage';
import { SHELL_NAMESPACES } from '@/i18n/resourceLoader';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@/app/App';
import { useAuthStore } from '@/auth/authStore';
import { reloadWhenBroughtBack } from '@/auth/loadPage';
import { listenToOtherTabs } from '@/auth/sessionChannel';
import { reportError } from '@/lib/reportError';
import '@/index.css';

function mountRoot(): void {
  const container = document.getElementById('root');
  if (!container) throw new Error('Root container #root not found');
  ReactDOM.createRoot(container).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

// Render a minimal, dependency-free fallback when bootstrap fails before React
// mounts. We can't rely on App/Toaster here (they may be exactly what failed),
// so this is plain DOM. `rehydrate()` never throws — it classifies the refresh
// failure (RES-WEB-1: 401/403 → clear auth; 5xx/network/decode → keep auth
// state and flip `dbUnavailable`, surfaced later by RequireAuth) and always
// resolves either way. So a rejection here means something more fundamental
// (mock worker, dynamic import) broke — surfacing it beats a silent blank
// screen.
function renderFatalFallback(): void {
  const container = document.getElementById('root');
  if (!container) return;
  container.textContent = 'Something went wrong while starting the app. Please reload the page.';
}

async function bootstrap() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { worker } = await import('@/mocks/browser');
    await worker.start({ onUnhandledFrame: 'warn' });
  }

  // Block the first paint until (a) we know whether the kf_refresh cookie buys
  // us a live session (otherwise <RequireAuth> redirects to /login before the
  // refresh resolves) and (b) the active locale's core i18n namespaces are
  // resident (common/errors/auth — WEB-PERF-002 lazy i18n). The two run in
  // parallel, so i18n adds ~zero latency over the auth round trip.
  // Listens before that: another tab may end or change the session meanwhile.
  listenToOtherTabs();
  await Promise.all([useAuthStore.getState().rehydrate(), initI18n()]);
  await followLanguageOfUser();

  // I1 (final review): the always-mounted shell chrome consumes SHELL_NAMESPACES
  // with useSuspense — an authenticated boot must have them resident before
  // first paint or the chrome suspends above every boundary into a blank
  // screen. Public boots (/login) stay core-only.
  if (useAuthStore.getState().isAuthenticated) {
    await i18n.loadNamespaces([...SHELL_NAMESPACES]);
  }

  reloadWhenBroughtBack(() => useAuthStore.getState().isLeaving);
  mountRoot();

  // Post-auth canvas preload + idle locale warm-up (WEB-PERF-002) — installed
  // after mount so it never delays first paint.
  installI18nPreload();
}

bootstrap().catch((error: unknown) => {
  // A rejected bootstrap used to leave a blank #root with no signal. Show the
  // dependency-free fallback FIRST — reportError localizes via i18n.t and may
  // itself throw if bootstrap failed before/inside initI18n.
  renderFatalFallback();
  try {
    reportError({ id: 'app.bootstrap', boundary: 'load', error, toast: false });
  } catch {
    // Nothing left to report with — the fallback is already on screen.
  }
});
