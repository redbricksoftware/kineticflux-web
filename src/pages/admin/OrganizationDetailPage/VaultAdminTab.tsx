import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { VaultSettingsCard } from '@/pages/settings/VaultSettingsPage/VaultSettingsCard';
import { useAdminLockVault } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { DeleteButton, SecondaryButton } from '@/components/ui';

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
        <p className="text-xs text-red-800">{t('lock.help')}</p>
        {!confirming ? (
          <SecondaryButton
            type="button"
            onClick={() => setConfirming(true)}
            className="border-red-300 text-red-700"
          >
            {t('admin.lock.cta')}
          </SecondaryButton>
        ) : (
          <div className="flex items-center gap-2">
            <DeleteButton
              type="button"
              onClick={() => void handleLock()}
              disabled={adminLock.isPending}
            >
              {t('admin.lock.confirm')}
            </DeleteButton>
            <SecondaryButton
              type="button"
              onClick={() => setConfirming(false)}
            >
              {t('wizard.common.cancel')}
            </SecondaryButton>
          </div>
        )}
      </section>
    </div>
  );
}
