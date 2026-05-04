import { Outlet, NavLink, useParams } from 'react-router';

export function SettingsLayout() {
  const { orgId } = useParams<{ orgId: string }>();
  return (
    <div className="grid grid-cols-[200px_1fr] gap-6 max-w-5xl mx-auto p-6">
      <aside className="border-r pr-4">
        <h2 className="text-sm font-semibold text-zinc-500 uppercase mb-2">Settings</h2>
        <nav className="flex flex-col gap-1 text-sm">
          <NavLink
            to="/settings/profile"
            className={({ isActive }) =>
              `px-2 py-1 rounded ${isActive ? 'bg-zinc-100' : 'hover:bg-zinc-50'}`
            }
          >
            Profile
          </NavLink>
          {orgId && (
            <NavLink
              to={`/organizations/${orgId}/settings/assist`}
              className={({ isActive }) =>
                `px-2 py-1 rounded ${isActive ? 'bg-zinc-100' : 'hover:bg-zinc-50'}`
              }
            >
              Assist
            </NavLink>
          )}
        </nav>
      </aside>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
