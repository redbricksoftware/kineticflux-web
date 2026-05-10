import { Outlet } from 'react-router';
import { Topbar } from './Topbar';
import { Sidebar } from './Sidebar';
import { Toaster } from './Toaster';
import { VaultLockBanner } from './VaultLockBanner';
import { useTheme } from '@/hooks/useTheme';

export function AppShell() {
  useTheme();

  return (
    <div className="flex h-screen flex-col">
      <Topbar />
      <VaultLockBanner />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex-1 overflow-auto bg-bg">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
