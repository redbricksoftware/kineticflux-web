import '@/i18n/index'; // side-effect: initializes i18next synchronously before first render
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@/app/App';
import { useAuthStore } from '@/auth/authStore';
import '@/index.css';

async function bootstrap() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { worker } = await import('@/mocks/browser');
    await worker.start({ onUnhandledRequest: 'warn' });
  }

  // Block the first paint until we know whether the kf_refresh cookie buys us a
  // live session. Otherwise <RequireAuth> sees isAuthenticated=false and redirects
  // to /login before the refresh round trip resolves.
  await useAuthStore.getState().rehydrate();

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

bootstrap();
