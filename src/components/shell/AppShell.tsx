import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Topbar } from './Topbar';
import { Sidebar } from './Sidebar';
import { Toaster } from './Toaster';
import { VaultLockBanner } from './VaultLockBanner';
import { OfflineBanner } from './OfflineBanner';
import { ErrorDetailsModal } from './ErrorDetailsModal';
import { ImpersonationBanner } from './ImpersonationBanner';
import { ElevationConfirmDialog } from './ElevationConfirmDialog';
import { AppWideConsentGate } from './AppWideConsentGate';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useTheme } from '@/hooks/useTheme';
import { dropAllAfterRefusal } from '@/lib/unsavedWork';
import { LoadingState } from '@/components/ui/page';
import { RefusedBanner } from '@/components/ui/unsaved-work';

export function AppShell() {
  useTheme();
  const orgId = useActiveOrgId();
  const userId = useAuthStore((s) => s.user?.userId);
  const { pathname } = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (mobileNavOpen) setMobileNavOpen(false);
  }
  useEffect(() => dropAllAfterRefusal, [orgId, userId]);
  const { t } = useTranslation();

  return (
    // Outer safety-net boundary (final review I1): the chrome below (Sidebar,
    // banners, global dialogs) uses SHELL_NAMESPACES with useSuspense, and
    // nothing above AppShell provides a Suspense ancestor. main.tsx's
    // authenticated-boot preload keeps those namespaces resident in the
    // common case; this boundary only catches future chrome-namespace drift
    // or a post-login edge, so it should rarely if ever actually suspend.
    // `t` here reads 'common' (CORE_NAMESPACES, always resident), so the
    // fallback label itself cannot suspend.
    <Suspense fallback={<LoadingState label={t('status.loading')} />}>
      <div className="flex h-screen flex-col overflow-x-hidden">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-fg focus:shadow-lg"
        >
          {t('nav.skipToContent')}
        </a>
        <Topbar
          mobileNavOpen={mobileNavOpen}
          onToggleMobileNav={() => setMobileNavOpen((open) => !open)}
        />
        <OfflineBanner />
        <ImpersonationBanner />
        <VaultLockBanner />
        <RefusedBanner />
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar
            mobileOpen={mobileNavOpen}
            onCloseMobile={() => setMobileNavOpen(false)}
          />
          <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 overflow-auto bg-bg focus:outline-none">
            {/* Catch-all readiness boundary (WEB-PERF-002): any authenticated page —
                eager or lazy — suspends here while its i18n namespace chunk (or its
                route chunk, for lazy routes without an inner boundary) loads. */}
            <Suspense fallback={<LoadingState label={t('status.loading')} />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        <Toaster />
        <ErrorDetailsModal />
        <ElevationConfirmDialog />
        <AppWideConsentGate />
      </div>
    </Suspense>
  );
}
