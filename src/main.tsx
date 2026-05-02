import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@/app/App';
import '@/index.css';

async function bootstrap() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    // The mocks module is created in Phase B; guard the import so a missing
    // module doesn't break Phase A typecheck or Vite dev.
    // @ts-expect-error - @/mocks/browser is created in Phase B Task B6
    const mod = await import('@/mocks/browser').catch(() => null);
    if (mod && 'worker' in mod) {
      await (mod as { worker: { start: (opts: unknown) => Promise<unknown> } }).worker.start({ onUnhandledRequest: 'warn' });
    }
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

bootstrap();
