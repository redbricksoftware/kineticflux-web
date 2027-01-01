import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { isVaultLocked, useVaultStatus, useLockVault } from '@/api/orgVault';
import { useLatestVaultOperation } from '@/api/vaultOperations';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import {
  PrimaryButton,
  SecondaryButton,
  StatusBadge,
  LoadingState,
  ErrorState,
  DescriptionList,
  DescriptionTerm,
  DescriptionDetails,
  Heading,
  Text,
} from '@/components/ui';
import { VaultStatusBanner } from './components/VaultStatusBanner';
import { InitVaultWizard } from './wizards/InitVaultWizard';
import { VerifyTokenModal } from '@/modals/VerifyTokenModal/VerifyTokenModal';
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

/**
 * The wizards stand beside what the status gives, not in it: they show tokens that nobody can get
 * again, and may not go when the status is refused, or not there (web-924-05).
 */
export function VaultSettingsCard({ orgId, initializeBlockedReason }: Props) {
  const status = useVaultStatus(orgId);
  const [active, setActive] = useState<ActiveModal>(null);
  const v = status.data;
  const close = () => setActive(null);
  return (
    <Fragment key={orgId}>
      <VaultStatus orgId={orgId} status={status} initializeBlockedReason={initializeBlockedReason} onStart={setActive} />
      {active === 'init' && <InitVaultWizard open orgId={orgId} onClose={close} />}
      {active === 'verify' && <VerifyTokenModal open orgId={orgId} onClose={close} />}
      {active === 'rotate' && <RotateVaultWizard open orgId={orgId} onClose={close} />}
      {active === 'resume' && <ResumeRotationWizard open orgId={orgId} threshold={v?.recoveryThreshold ?? 0} onClose={close} />}
      {active === 'recover' && (
        // recoveryThreshold / recoveryTotalShares come from GET /vault/status.
        // They are `null` only when the org has no recovery shares configured,
        // in which case we fall back to a 3/5 default for the wizard inputs.
        <RecoverVaultWizard
          open
          orgId={orgId}
          minShares={v?.recoveryThreshold ?? 3}
          maxShares={v?.recoveryTotalShares ?? 5}
          onClose={close}
        />
      )}
      {active === 'migrate' && (
        <MigrateConfirmDialog open orgId={orgId} pendingCount={v?.migrationPendingCount ?? 0} onClose={close} />
      )}
      {active === 'recovery-shares' && <AddRecoverySharesWizard open orgId={orgId} onClose={close} />}
    </Fragment>
  );
}

function VaultStatus({ orgId, status, initializeBlockedReason, onStart }: Props & { status: ReturnType<typeof useVaultStatus>; onStart: (wizard: ActiveModal) => void }) {
  const { t } = useTranslation('vault');
  const lock = useLockVault(orgId);
  const canManage = useAuthStore((s) => s.hasPermission(orgId, PermissionENUM.MANAGE_ORG_VAULT));
  const operation = useLatestVaultOperation(orgId, canManage && (status.data?.pendingKekVersion != null || status.data?.migrationPending === true));

  if (!status.data) {
    if (!status.isError) return <LoadingState label={t('page.loading')} />;
    return (
      <ErrorState
        title={t('page.couldNotLoad')}
        description={messageFor(status.error, t)}
        action={<SecondaryButton onClick={() => void status.refetch()}>{t('wizard.common.tryAgain')}</SecondaryButton>}
      />
    );
  }

  const v = status.data;
  const isActive = v.status === OrgVaultStatusENUM.ACTIVE;
  const isLocked = isVaultLocked(v);
  // By a person. The key can only be changed after it was opened again.
  const isLockedByPerson = v.status === OrgVaultStatusENUM.LOCKED;
  const isPending = v.pendingKekVersion !== null;
  // Svc works on it, whoever began it. An older svc does not say.
  const running = operation.data?.status === 'running' ? operation.data.kind : null;
  const isStranded = v.status === OrgVaultStatusENUM.STRANDED;

  async function onLock() {
    try {
      await lock.mutateAsync();
      useAlertStore.getState().push({ variant: 'success', title: t('admin.lock.toast.success') });
    } catch {
      // The global MutationCache.onError sink says why.
    }
  }

  let statusIntent: React.ComponentProps<typeof StatusBadge>['intent'];
  let statusLabel: string;
  if (isStranded) {
    statusLabel = t('status.stranded');
    statusIntent = 'danger';
  } else if (isPending && !isLockedByPerson && running === 'rotation') {
    statusLabel = t('status.rotating');
    statusIntent = 'info';
  } else if (isPending && !isLockedByPerson) {
    statusLabel = t('status.rotationInterrupted');
    statusIntent = 'danger';
  } else if (isLocked) {
    statusLabel = t('status.locked');
    statusIntent = 'warning';
  } else if (isActive) {
    statusLabel = t('status.active');
    statusIntent = 'success';
  } else {
    statusLabel = t('status.uninitialized');
    statusIntent = 'neutral';
  }

  return (
    <section className="rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <Heading level={2} className="text-base font-semibold">{t('page.title')}</Heading>
          <Text className="text-xs">{t('page.description')}</Text>
        </div>
        <StatusBadge intent={statusIntent} className="shrink-0">{statusLabel}</StatusBadge>
      </header>

      <VaultStatusBanner view={v} running={running} />

      <DescriptionList>
        <DescriptionTerm>{t('metadata.kekVersion')}</DescriptionTerm>
        <DescriptionDetails className="font-mono text-xs">{v.kekVersion != null ? `v${v.kekVersion}` : t('metadata.kekVersion.none')}</DescriptionDetails>
        <DescriptionTerm>{t('metadata.migration')}</DescriptionTerm>
        <DescriptionDetails className="font-mono text-xs">
          {v.migrationPending
            ? t('metadata.migration.pending', { count: v.migrationPendingCount })
            : t('metadata.migration.complete')}
        </DescriptionDetails>
      </DescriptionList>

      {canManage && !isStranded && (
        <div className="flex flex-wrap gap-2">
          {v.status === OrgVaultStatusENUM.UNINITIALIZED && (
            <PrimaryButton
              disabled={!!initializeBlockedReason}
              title={initializeBlockedReason}
              onClick={() => onStart('init')}
            >
              {t('card.cta.initialize')}
            </PrimaryButton>
          )}
          {(isLocked || (v.newTokenUnconfirmedSince && !isPending)) && (
            <PrimaryButton onClick={() => onStart('verify')}>
              {t('card.cta.verify')}
            </PrimaryButton>
          )}
          {isPending && !isLockedByPerson && !running && (
            <PrimaryButton onClick={() => onStart('resume')}>
              {t('card.cta.resume')}
            </PrimaryButton>
          )}
          {v.migrationPending && !isLocked && !isPending && !running && (
            <PrimaryButton onClick={() => onStart('migrate')}>
              {t('card.cta.migrate')}
            </PrimaryButton>
          )}
          {isActive && !isLocked && !isPending && (
            <>
              <SecondaryButton onClick={() => onStart('rotate')}>
                {t('card.cta.rotate')}
              </SecondaryButton>
              <SecondaryButton onClick={onLock} aria-describedby="vault-lock-help">
                {t('card.cta.lock')}
              </SecondaryButton>
              <SecondaryButton onClick={() => onStart('recovery-shares')}>
                {t('card.cta.recoveryShares')}
              </SecondaryButton>
            </>
          )}
        </div>
      )}

      {canManage && isActive && !isLocked && !isPending && !isStranded && (
        <p id="vault-lock-help" className="text-xs text-zinc-600 dark:text-zinc-400">{t('lock.help')}</p>
      )}

      {canManage && (isActive || isLockedByPerson) && (
        <details className="text-xs text-zinc-600 dark:text-zinc-400">
          <summary className="cursor-pointer">{t('card.disclosure.lostToken')}</summary>
          <div className="mt-2 space-y-2">
            <p>{t('card.disclosure.lostToken.body')}</p>
            <SecondaryButton onClick={() => onStart('recover')}>
              {t('card.disclosure.lostToken.cta')}
            </SecondaryButton>
          </div>
        </details>
      )}
    </section>
  );
}
