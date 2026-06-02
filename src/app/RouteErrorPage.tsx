import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { useTranslation } from 'react-i18next';
import { reportError } from '@/lib/reportError';
import { SecondaryButton, Heading, Text } from '@/components/ui';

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
      <Heading>{t('route.title')}</Heading>
      <Text className="max-w-prose">{t('route.body')}</Text>
      <SecondaryButton
        type="button"
        className="mt-2"
        onClick={() => window.location.reload()}
      >
        {t('route.reload')}
      </SecondaryButton>
    </div>
  );
}
