import { useTranslation } from 'react-i18next';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { isVaultLocked, type VaultStatusView } from '@/api/orgVault';
import type { VaultOperation } from '@/api/vaultOperations';
import { Banner } from '@/components/ui';

interface Props {
  view: VaultStatusView;
  /** What svc is working on. */
  running?: VaultOperation['kind'] | null;
}

export function VaultStatusBanner({ view, running }: Props) {
  const { t, i18n } = useTranslation('vault');

  if (view.status === OrgVaultStatusENUM.UNINITIALIZED) {
    return (
      <Banner intent="info">
        {t('card.banner.uninitialized')}
      </Banner>
    );
  }
  // Priority: stranded > locked > rotation-interrupted > migration-pending.
  // STRANDED wins because the Transit key is gone — every Rotate/Verify/Recover
  // is doomed to fail; nothing the user can do from this card helps.
  if (view.status === OrgVaultStatusENUM.STRANDED) {
    // role="alert" required for screen reader urgency (tests assert this)
    return (
      <div role="alert" className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-700 dark:text-red-400">
        {t('card.banner.stranded')}
      </div>
    );
  }
  // Priority: locked > rotation-interrupted > new token not entered > migration-pending
  if (isVaultLocked(view)) {
    return (
      <div role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-amber-700 dark:text-amber-400">
        {t('card.banner.locked')}
      </div>
    );
  }
  if (running) {
    return <Banner intent="info">{t(running === 'rotation' ? 'card.banner.rotationRunning' : 'card.banner.migrationRunning')}</Banner>;
  }
  if (view.pendingKekVersion !== null) {
    return (
      <div role="alert" className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-700 dark:text-red-400">
        {t('card.banner.rotationInterrupted')}
      </div>
    );
  }
  if (view.newTokenUnconfirmedSince) {
    return (
      <Banner intent="warning">
        {t('card.banner.tokenUnconfirmed', { since: new Date(view.newTokenUnconfirmedSince).toLocaleString(i18n.language) })}
      </Banner>
    );
  }
  if (view.migrationPending) {
    return (
      <Banner intent="warning">
        {t('card.banner.migrationPending', { count: view.migrationPendingCount })}
      </Banner>
    );
  }
  return null;
}
