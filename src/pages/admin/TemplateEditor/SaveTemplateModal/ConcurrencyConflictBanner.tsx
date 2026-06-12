import { useTranslation } from 'react-i18next';
import { SecondaryButton } from '@/components/ui';

interface Props {
  currentLockVersion: number;
  yourLockVersion: number;
  lastUpdatedByUserId: string | null;
  onReload: () => void;
}

export function ConcurrencyConflictBanner({
  currentLockVersion,
  yourLockVersion,
  lastUpdatedByUserId,
  onReload,
}: Props) {
  const { t } = useTranslation('admin');
  return (
    <div role="alert" className="rounded border border-amber-400 bg-amber-50 p-3 text-sm">
      {/* web-30-F4: use separate translation keys so the "by <user>" connector
          is localizable rather than an English literal concatenated at runtime. */}
      <p>
        {lastUpdatedByUserId
          ? t('templateEditor.conflict.messageByUser', {
              user: lastUpdatedByUserId,
              current: currentLockVersion,
              yours: yourLockVersion,
            })
          : t('templateEditor.conflict.message', {
              current: currentLockVersion,
              yours: yourLockVersion,
            })}
      </p>
      <p className="mt-1">{t('templateEditor.conflict.lostWarning')}</p>
      <SecondaryButton
        type="button"
        className="mt-2"
        onClick={onReload}
      >
        {t('templateEditor.conflict.reload')}
      </SecondaryButton>
    </div>
  );
}
