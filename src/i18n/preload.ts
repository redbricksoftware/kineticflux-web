// Post-auth i18n namespace warm-up (WEB-PERF-002).
//
// The canvas pages are EAGERLY imported in routes.tsx (deliberate: no Suspense
// churn in the app's central feature), so their namespaces — including the
// ~713KB `components` catalog — are fetched as soon as a session is
// authenticated rather than when the route mounts. Everything else in the
// ACTIVE locale warms on idle so in-app navigation never waits on a locale
// fetch. Unauthenticated visitors (/login) trigger none of this.
import i18n from './index';
import { ALL_NAMESPACES, CANVAS_NAMESPACES } from './resourceLoader';
import { useAuthStore } from '@/auth/authStore';

function scheduleIdle(cb: () => void): void {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => cb());
  } else {
    // Safari / jsdom: no requestIdleCallback.
    setTimeout(cb, 1_500);
  }
}

export function installI18nPreload(): void {
  let warmed = false;

  const warm = (): void => {
    if (warmed) return;
    warmed = true;
    void i18n.loadNamespaces([...CANVAS_NAMESPACES]);
    scheduleIdle(() => {
      // Already-loaded namespaces are a no-op inside i18next; this just fills
      // in the remainder for the active locale.
      void i18n.loadNamespaces([...ALL_NAMESPACES]);
    });
  };

  if (useAuthStore.getState().isAuthenticated) {
    warm();
    return;
  }
  const unsubscribe = useAuthStore.subscribe((state) => {
    if (state.isAuthenticated) {
      unsubscribe();
      warm();
    }
  });
}
