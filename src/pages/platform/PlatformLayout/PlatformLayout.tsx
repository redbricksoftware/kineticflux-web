import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { GlobalSearchDialog } from '../GlobalSearchDialog/GlobalSearchDialog';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useEndImpersonation } from '@/api/platform/useEndImpersonation';
import { PrimaryButton, Text } from '@/components/ui';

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
        <div className="max-w-md rounded-lg border border-zinc-200 bg-white p-6 text-center dark:border-white/10 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">{t('impersonationBlock.title')}</h2>
          <Text className="mt-2">{t('impersonationBlock.body')}</Text>
          <div className="mt-4">
            <PrimaryButton
              type="button"
              onClick={() => endImpersonation.mutate()}
              disabled={endImpersonation.isPending}
            >
              {t('impersonationBlock.endButton')}
            </PrimaryButton>
          </div>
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
