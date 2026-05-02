import { Outlet } from 'react-router';
import { Topbar } from './Topbar';
import { Sidebar } from './Sidebar';
import { Toaster } from './Toaster';

export function AppShell() {
  return (
    <div className="flex h-screen flex-col">
      <Topbar />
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
