import { useTranslation } from 'react-i18next';
import { Outlet, NavLink } from 'react-router';

const ITEMS = [
  { to: '/platform', key: 'dashboard', end: true },
  { to: '/platform/flows', key: 'flows' },
  { to: '/platform/drift', key: 'drift' },
  { to: '/platform/runs/failed', key: 'failedRuns' },
  { to: '/platform/audit', key: 'auditLog' },
] as const;

const COMING_LATER = ['Cross-org logs', 'Impersonate org', 'Vendor health', 'Cost & usage'];

export function PlatformLayout() {
  const { t } = useTranslation('platform');
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r bg-muted/30 p-3 text-sm">
        <div className="mb-3 px-2 text-xs uppercase tracking-wider text-muted-fg">
          {t('section.title')}
        </div>
        {ITEMS.map((it) => (
          <NavLink
            key={it.key}
            to={it.to}
            end={'end' in it ? it.end : false}
            className={({ isActive }) =>
              `block rounded px-3 py-2 mb-1 ${
                isActive
                  ? 'bg-border font-medium text-fg'
                  : 'text-muted-fg hover:bg-muted hover:text-fg'
              }`
            }
          >
            {t(`nav.${it.key}`)}
          </NavLink>
        ))}
        <div className="mt-6 px-2 text-[10px] uppercase tracking-wider text-muted-fg">
          {t('nav.comingLater')}
        </div>
        {COMING_LATER.map((label) => (
          <div key={label} className="px-3 py-1.5 text-muted-fg/60">
            {label}
          </div>
        ))}
      </aside>
      <main className="flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}
