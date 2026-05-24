import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { VaultSettingsCard } from '@/pages/settings/VaultSettingsPage/VaultSettingsCard';
import { useAdminLockVault } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';

export function VaultAdminTab() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const { t } = useTranslation('vault');
  const adminLock = useAdminLockVault(orgId);
  const [confirming, setConfirming] = useState(false);

  async function handleLock() {
    try {
      await adminLock.mutateAsync();
      useAlertStore.getState().push({ variant: 'success', title: t('admin.lock.toast.success') });
      setConfirming(false);
    } catch {
      useAlertStore.getState().push({ variant: 'error', title: t('wizard.common.unexpectedError') });
    }
  }

  return (
    <div className="space-y-4">
      <VaultSettingsCard orgId={orgId} initializeBlockedReason={t('smoke.adminInitDeclined')} />

      <section className="rounded border border-red-200 bg-red-50 p-4 space-y-2">
        <h3 className="text-sm font-semibold text-red-900">{t('admin.lock.title')}</h3>
        <p className="text-xs text-red-800">{t('admin.lock.description')}</p>
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded border border-red-300 bg-white px-3 py-1 text-sm text-red-700"
          >
            {t('admin.lock.cta')}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLock}
              disabled={adminLock.isPending}
              className="rounded bg-red-600 px-3 py-1 text-sm text-white disabled:bg-red-300"
            >
              {t('admin.lock.confirm')}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded border border-zinc-300 px-3 py-1 text-sm"
            >
              {t('wizard.common.cancel')}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
