import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { useTranslation } from 'react-i18next';
import { reportError } from '@/lib/reportError';

/**
 * Route-level error boundary. Wired as `errorElement` on the authenticated
 * layout route (and explicitly on the FlowsCanvasPage route) so a render throw
 * in a page — including a canvas / xyflow / Recharts crash — renders here in
 * place of the failed route subtree, WITHOUT blanking the surrounding app shell
 * (the shell layout's Outlet hosts this element).
 *
 * The error is reported once into the error console (no toast — the in-page
 * message is the surface) so the crash is captured for diagnosis instead of
 * disappearing into a blank screen.
 */
export function RouteErrorPage() {
  const error = useRouteError();
  const { t } = useTranslation('errors');

  useEffect(() => {
    reportError({ id: 'route.render', boundary: 'render', error, toast: false });
  }, [error]);

  return (
    <div
      role="alert"
      className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"
    >
      <h1 className="text-xl font-semibold">{t('route.title')}</h1>
      <p className="max-w-prose text-sm text-muted-fg">{t('route.body')}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-2 rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
      >
        {t('route.reload')}
      </button>
    </div>
  );
}
