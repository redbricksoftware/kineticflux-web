import { Component, type ErrorInfo, type ReactNode } from 'react';
import i18n from '@/i18n';
import { reportError } from '@/lib/reportError';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

// Hardcoded last-resort copy — used only if i18n.t() itself throws (see
// safeT below). Mirrors main.tsx's renderFatalFallback(), which exists for
// exactly the same reason: bootstrap fallback can't assume ANY of its own
// dependencies (i18n included) survived whatever broke.
const FALLBACK_EN = {
  title: 'The app hit an error',
  body: 'Something went wrong before this page could load. Reloading usually clears it — if it keeps happening, contact your administrator.',
  reload: 'Reload page',
};

// i18n.t() degrades to the key (never throws) under normal operation — this
// try/catch is defense-in-depth for the case where i18n itself is what broke.
function safeT(key: string, fallback: string): string {
  try {
    const value: unknown = i18n.t(key, { ns: 'errors' });
    return typeof value === 'string' && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

/**
 * The true outermost render boundary — wraps <Providers><RouterProvider/>
 * </Providers> in App.tsx (RES-WEB-2).
 *
 * Everything INSIDE <RouterProvider> already has a boundary closer to the
 * source via react-router's `errorElement` mechanism (routes.tsx):
 * RootErrorPage covers pre-auth pages, the auth guards, and AppShell's own
 * chrome; RouteErrorPage covers every authenticated page while preserving the
 * app shell. Those are real React error boundaries (errorElement is
 * implemented with one internally) with nicer, more specific UX, so a throw
 * anywhere in that tree is caught there FIRST and never reaches this one.
 *
 * What's left uncovered — and what this boundary exists for — is anything
 * OUTSIDE the router: a render throw in <Providers> itself
 * (QueryClientProvider / TokenSvcProvider / EvalSvcProvider / TooltipProvider)
 * or, in the pathological case, a throw inside RootErrorPage's own render.
 * Reuses the `errors:rootRoute.*` copy — from the user's perspective this is
 * the identical "the whole app died, reload" experience RootErrorPage shows;
 * a distinct reportError `id` keeps the two traceable as separate boundaries.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportError({
      id: 'app.boundary.crash',
      boundary: 'render',
      error,
      raw: info.componentStack,
      toast: false,
    });
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-muted p-8 text-center"
      >
        <h1 className="text-lg font-semibold text-fg">
          {safeT('rootRoute.title', FALLBACK_EN.title)}
        </h1>
        <p className="max-w-prose text-sm text-muted-fg">
          {safeT('rootRoute.body', FALLBACK_EN.body)}
        </p>
        <button
          type="button"
          className="mt-2 rounded-md border border-border bg-bg px-3 py-1.5 text-sm font-medium text-fg hover:bg-muted"
          onClick={() => window.location.reload()}
        >
          {safeT('rootRoute.reload', FALLBACK_EN.reload)}
        </button>
      </div>
    );
  }
}
