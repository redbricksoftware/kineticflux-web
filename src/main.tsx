import '@/i18n/index'; // side-effect: initializes i18next synchronously before first render
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@/app/App';
import { useAuthStore } from '@/auth/authStore';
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
// so this is plain DOM. `rehydrate()` itself swallows refresh errors, so a
// rejection here means something more fundamental (mock worker, dynamic import)
// broke — surfacing it beats a silent blank screen.
function renderFatalFallback(): void {
  const container = document.getElementById('root');
  if (!container) return;
  container.textContent = 'Something went wrong while starting the app. Please reload the page.';
}

async function bootstrap() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { worker } = await import('@/mocks/browser');
    await worker.start({ onUnhandledRequest: 'warn' });
  }

  // Block the first paint until we know whether the kf_refresh cookie buys us a
  // live session. Otherwise <RequireAuth> sees isAuthenticated=false and redirects
  // to /login before the refresh round trip resolves.
  await useAuthStore.getState().rehydrate();

  mountRoot();
}

bootstrap().catch((error: unknown) => {
  // A rejected bootstrap used to leave a blank #root with no signal. Route the
  // failure through the error console/toast pipeline and show a fallback.
  reportError({ id: 'app.bootstrap', boundary: 'load', error, toast: false });
  renderFatalFallback();
});
