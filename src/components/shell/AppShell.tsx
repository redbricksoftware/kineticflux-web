import { Suspense, useEffect } from 'react';
import { Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Topbar } from './Topbar';
import { Sidebar } from './Sidebar';
import { Toaster } from './Toaster';
import { VaultLockBanner } from './VaultLockBanner';
import { ErrorDetailsModal } from './ErrorDetailsModal';
import { ErrorConsoleDock } from './ErrorConsoleDock';
import { ImpersonationBanner } from './ImpersonationBanner';
import { ElevationConfirmDialog } from './ElevationConfirmDialog';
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
    <div className="flex h-screen flex-col">
      <Topbar />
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
    </div>
  );
}
