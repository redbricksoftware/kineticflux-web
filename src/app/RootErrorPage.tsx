import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { useTranslation } from 'react-i18next';
import { reportError } from '@/lib/reportError';
import { SecondaryButton, Heading, Text } from '@/components/ui';

/**
 * Root-level error boundary — the last line of defense.
 *
 * `RouteErrorPage` is wired on a pathless layout route INSIDE the authenticated
 * branch, so it can only catch throws from pages rendered into AppShell's
 * Outlet. Everything else — the pre-auth pages (/login, the password flows,
 * /403, /oauth/consent), the RequireAuth / RequirePasswordChanged guards, and
 * AppShell's own chrome — used to bubble past it to React Router's built-in
 * error screen: unstyled, unlocalized, and never routed through reportError.
 * This element closes that gap, so no render throw escapes the error console.
 *
 * Chrome-less on purpose: it renders in place of the WHOLE app tree, so it can
 * assume no AppShell, no auth state, and no ancestor height — hence the same
 * standalone `min-h-screen` shell the pre-auth pages use.
 */
export function RootErrorPage() {
  const error = useRouteError();
  // No Suspense boundary sits above RouterProvider (app/providers.tsx), and this
  // element renders only when everything else already failed — so the i18n hook
  // must not be able to suspend here. `errors` is a CORE namespace loaded before
  // first paint; if that fetch failed, t() degrades to the key rather than
  // throwing a second time inside the boundary.
  const { t } = useTranslation('errors', { useSuspense: false });

  useEffect(() => {
    // Distinct id from RouteErrorPage's `route.render`: this one means the app
    // shell itself never came up, which is a different diagnosis.
    reportError({ id: 'route.render.root', boundary: 'render', error, toast: false });
  }, [error]);

  return (
    <div
      role="alert"
      className="flex min-h-screen flex-col items-center justify-center gap-3 bg-muted p-8 text-center"
    >
      <Heading>{t('rootRoute.title')}</Heading>
      <Text className="max-w-prose">{t('rootRoute.body')}</Text>
      <SecondaryButton type="button" className="mt-2" onClick={() => window.location.reload()}>
        {t('rootRoute.reload')}
      </SecondaryButton>
    </div>
  );
}
