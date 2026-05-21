import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { GlobalSearchDialog } from '../GlobalSearchDialog/GlobalSearchDialog';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useEndImpersonation } from '@/api/platform/useEndImpersonation';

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
      <main className="min-h-screen p-6">
        <Outlet />
      </main>
      <GlobalSearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
