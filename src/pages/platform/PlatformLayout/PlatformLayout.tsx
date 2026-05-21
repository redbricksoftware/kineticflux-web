import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, NavLink } from 'react-router';
import { GlobalSearchDialog } from '../GlobalSearchDialog/GlobalSearchDialog';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useEndImpersonation } from '@/api/platform/useEndImpersonation';

const ITEMS = [
  { to: '/platform', key: 'dashboard', end: true },
  { to: '/platform/flows', key: 'flows' },
  { to: '/platform/drift', key: 'drift' },
  { to: '/platform/runs/failed', key: 'failedRuns' },
  { to: '/platform/audit', key: 'auditLog' },
  { to: '/platform/health', key: 'systemHealth' },
  { to: '/platform/impersonate/history', key: 'impersonateHistory' },
] as const;

const COMING_LATER = ['Cross-org logs', 'Vendor health', 'Cost & usage'];

export function PlatformLayout() {
  const { t } = useTranslation('platform');
  const [searchOpen, setSearchOpen] = useState(false);
  const impersonationSession = useImpersonationCurrent().data?.session ?? null;
  const endImpersonation = useEndImpersonation();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (impersonationSession) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-lg border border-border bg-card-bg p-6 text-center">
          <h2 className="text-lg font-semibold text-fg">{t('impersonationBlock.title')}</h2>
          <p className="mt-2 text-sm text-muted-fg">{t('impersonationBlock.body')}</p>
          <button
            type="button"
            onClick={() => endImpersonation.mutate()}
            disabled={endImpersonation.isPending}
            className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {t('impersonationBlock.endButton')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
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
    <GlobalSearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
