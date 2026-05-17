import { useEffect } from 'react';
import { Outlet } from 'react-router';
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

export function AppShell() {
  useTheme();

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
          <Outlet />
        </main>
      </div>
      <Toaster />
      <ErrorDetailsModal />
      <ErrorConsoleDock />
      <ElevationConfirmDialog />
    </div>
  );
}
