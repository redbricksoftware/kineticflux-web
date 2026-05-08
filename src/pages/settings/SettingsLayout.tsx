import { Outlet } from 'react-router';

export function SettingsLayout() {
  return (
    <div className="mx-auto max-w-3xl p-6">
      <Outlet />
    </div>
  );
}
