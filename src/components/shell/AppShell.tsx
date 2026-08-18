import { Suspense, useEffect } from 'react';
import { Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Topbar } from './Topbar';
import { Sidebar } from './Sidebar';
import { Toaster } from './Toaster';
import { VaultLockBanner } from './VaultLockBanner';
import { OfflineBanner } from './OfflineBanner';
import { ErrorDetailsModal } from './ErrorDetailsModal';
import { ErrorConsoleDock } from './ErrorConsoleDock';
import { ImpersonationBanner } from './ImpersonationBanner';
import { ElevationConfirmDialog } from './ElevationConfirmDialog';
import { AppWideConsentGate } from './AppWideConsentGate';
import { useTheme } from '@/hooks/useTheme';
import { setImpersonationActiveMirror } from '@/api/client';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { LoadingState } from '@/components/ui/page';

export function AppShell() {
  useTheme();
  const { t } = useTranslation();

  const { data: imp } = useImpersonationCurrent();
  useEffect(() => { setImpersonationActiveMirror(!!imp); }, [imp]);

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
      <div className="flex h-screen flex-col">
        <Topbar />
        <OfflineBanner />
        <ImpersonationBanner />
        <VaultLockBanner />
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <main className="flex-1 overflow-auto bg-bg">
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
        <ErrorConsoleDock />
        <ElevationConfirmDialog />
        <AppWideConsentGate />
      </div>
    </Suspense>
  );
}
