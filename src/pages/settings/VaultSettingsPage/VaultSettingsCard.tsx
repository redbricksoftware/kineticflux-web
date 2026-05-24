import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useVaultStatus, useLockVault } from '@/api/orgVault';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { VaultStatusBanner } from './components/VaultStatusBanner';
import { InitVaultWizard } from './wizards/InitVaultWizard';
import { VerifyTokenModal } from './wizards/VerifyTokenModal';
import { RotateVaultWizard } from './wizards/RotateVaultWizard';
import { ResumeRotationWizard } from './wizards/ResumeRotationWizard';
import { RecoverVaultWizard } from './wizards/RecoverVaultWizard';
import { MigrateConfirmDialog } from './wizards/MigrateConfirmDialog';
import { AddRecoverySharesWizard } from './wizards/AddRecoverySharesWizard';

type ActiveModal = null | 'init' | 'verify' | 'rotate' | 'resume' | 'recover' | 'migrate' | 'recovery-shares';

interface Props {
  orgId: string;
  /** Disable Initialize button when called from /admin/...; tooltip explains why. */
  initializeBlockedReason?: string;
}

export function VaultSettingsCard({ orgId, initializeBlockedReason }: Props) {
  const { t } = useTranslation('vault');
  const status = useVaultStatus(orgId);
  const lock = useLockVault(orgId);
  const canManage = useAuthStore((s) => s.hasPermission(orgId, PermissionENUM.MANAGE_ORG_VAULT));
  const [active, setActive] = useState<ActiveModal>(null);

  if (status.isLoading || !status.data) {
    return (
      <div className="rounded border border-zinc-200 p-4 animate-pulse">
        <div className="h-4 w-1/3 bg-zinc-100" />
      </div>
    );
  }

  const v = status.data;
  const isActive = v.status === OrgVaultStatusENUM.ACTIVE;
  const isLocked = isActive && v.cacheState === 'locked';
  const isInterrupted = v.pendingKekVersion !== null;
  const isStranded = v.status === OrgVaultStatusENUM.STRANDED;

  async function onLock() {
    try {
      await lock.mutateAsync();
      useAlertStore.getState().push({ variant: 'success', title: 'Vault locked' });
    } catch {
      useAlertStore.getState().push({ variant: 'error', title: t('wizard.common.unexpectedError') });
    }
  }

  let statusLabel: string;
  let statusClass: string;
  if (isStranded) {
    statusLabel = t('status.stranded');
    statusClass = 'bg-red-100 text-red-800';
  } else if (isInterrupted) {
    statusLabel = t('status.rotationInterrupted');
    statusClass = 'bg-red-100 text-red-800';
  } else if (isLocked) {
    statusLabel = t('status.locked');
    statusClass = 'bg-amber-100 text-amber-800';
  } else if (isActive) {
    statusLabel = t('status.active');
    statusClass = 'bg-green-100 text-green-800';
  } else {
    statusLabel = t('status.uninitialized');
    statusClass = 'bg-zinc-100 text-zinc-700';
  }

  return (
    <section className="rounded border border-zinc-200 bg-white p-4 space-y-4">
      <header className="flex items-start justify-between">
        <div>
          <h2 className="text-base font-semibold">{t('page.title')}</h2>
          <p className="text-xs text-zinc-500">{t('page.description')}</p>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${statusClass}`}>
          {statusLabel}
        </span>
      </header>

      <VaultStatusBanner view={v} />

      <dl className="grid grid-cols-[140px_1fr] gap-y-1 text-sm">
        <dt className="text-zinc-500">{t('metadata.kekVersion')}</dt>
        <dd className="font-mono text-xs">{v.kekVersion != null ? `v${v.kekVersion}` : t('metadata.kekVersion.none')}</dd>
        <dt className="text-zinc-500">{t('metadata.migration')}</dt>
        <dd className="font-mono text-xs">
          {v.migrationPending
            ? t('metadata.migration.pending', { count: v.migrationPendingCount })
            : t('metadata.migration.complete')}
        </dd>
      </dl>

      {canManage && !isStranded && (
        <div className="flex flex-wrap gap-2">
          {v.status === OrgVaultStatusENUM.UNINITIALIZED && (
            <button
              type="button"
              disabled={!!initializeBlockedReason}
              title={initializeBlockedReason}
              onClick={() => setActive('init')}
              className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
            >
              {t('card.cta.initialize')}
            </button>
          )}
          {isLocked && (
            <button
              type="button"
              onClick={() => setActive('verify')}
              className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
            >
              {t('card.cta.verify')}
            </button>
          )}
          {isInterrupted && (
            <button
              type="button"
              onClick={() => setActive('resume')}
              className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
            >
              {t('card.cta.resume')}
            </button>
          )}
          {v.migrationPending && !isLocked && !isInterrupted && (
            <button
              type="button"
              onClick={() => setActive('migrate')}
              className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
            >
              {t('card.cta.migrate')}
            </button>
          )}
          {isActive && !isLocked && !isInterrupted && (
            <>
              <button
                type="button"
                onClick={() => setActive('rotate')}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('card.cta.rotate')}
              </button>
              <button
                type="button"
                onClick={onLock}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('card.cta.lock')}
              </button>
              <button
                type="button"
                onClick={() => setActive('recovery-shares')}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('card.cta.recoveryShares')}
              </button>
            </>
          )}
        </div>
      )}

      {canManage && isActive && !isStranded && (
        <details className="text-xs text-zinc-600">
          <summary className="cursor-pointer">{t('card.disclosure.lostToken')}</summary>
          <div className="mt-2 space-y-2">
            <p>{t('card.disclosure.lostToken.body')}</p>
            <button
              type="button"
              onClick={() => setActive('recover')}
              className="rounded border border-zinc-300 px-3 py-1 text-xs"
            >
              {t('card.disclosure.lostToken.cta')}
            </button>
          </div>
        </details>
      )}

      {active === 'init' && <InitVaultWizard open orgId={orgId} onClose={() => setActive(null)} />}
      {active === 'verify' && <VerifyTokenModal open orgId={orgId} onClose={() => setActive(null)} />}
      {active === 'rotate' && <RotateVaultWizard open orgId={orgId} onClose={() => setActive(null)} />}
      {active === 'resume' && <ResumeRotationWizard open orgId={orgId} onClose={() => setActive(null)} />}
      {active === 'recover' && (
        // FIXME: ideally read the org's actual configured threshold + totalShares
        // from /vault/status (which currently returns neither — needs a small
        // backend change to expose them so this isn't hardcoded). Defaulting
        // to 3-of-5 since that's the InitVaultWizard's recommended default
        // and matches what most orgs will have configured. minShares=2 was
        // wrong — every recover flow needs at least the threshold (typically
        // 3), not 2. (meta task #35)
        <RecoverVaultWizard open orgId={orgId} minShares={3} maxShares={5} onClose={() => setActive(null)} />
      )}
      {active === 'migrate' && (
        <MigrateConfirmDialog open orgId={orgId} pendingCount={v.migrationPendingCount} onClose={() => setActive(null)} />
      )}
      {active === 'recovery-shares' && <AddRecoverySharesWizard open orgId={orgId} onClose={() => setActive(null)} />}
    </section>
  );
}
