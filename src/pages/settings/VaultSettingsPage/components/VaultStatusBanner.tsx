import { useTranslation } from 'react-i18next';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { VaultStatusView } from '@/api/orgVault';

interface Props {
  view: VaultStatusView;
}

export function VaultStatusBanner({ view }: Props) {
  const { t } = useTranslation('vault');

  if (view.status === OrgVaultStatusENUM.UNINITIALIZED) {
    return (
      <div className="rounded border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-800">
        {t('card.banner.uninitialized')}
      </div>
    );
  }
  // Priority: stranded > locked > rotation-interrupted > migration-pending.
  // STRANDED wins because the Transit key is gone — every Rotate/Verify/Recover
  // is doomed to fail; nothing the user can do from this card helps.
  if (view.status === OrgVaultStatusENUM.STRANDED) {
    return (
      <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">
        {t('card.banner.stranded')}
      </div>
    );
  }
  // Priority: locked > rotation-interrupted > migration-pending
  if (view.cacheState === 'locked') {
    return (
      <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
        {t('card.banner.locked')}
      </div>
    );
  }
  if (view.pendingKekVersion !== null) {
    return (
      <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">
        {t('card.banner.rotationInterrupted')}
      </div>
    );
  }
  if (view.migrationPending) {
    return (
      <div className="rounded border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
        {t('card.banner.migrationPending', { count: view.migrationPendingCount })}
      </div>
    );
  }
  return null;
}
