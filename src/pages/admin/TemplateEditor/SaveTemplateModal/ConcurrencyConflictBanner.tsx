import { useTranslation } from 'react-i18next';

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
      <p>
        {t('templateEditor.conflict.message', {
          by: lastUpdatedByUserId ? ` by ${lastUpdatedByUserId}` : '',
          current: currentLockVersion,
          yours: yourLockVersion,
        })}
      </p>
      <p className="mt-1">{t('templateEditor.conflict.lostWarning')}</p>
      <button
        type="button"
        className="mt-2 rounded bg-amber-600 px-2 py-1 text-xs text-white"
        onClick={onReload}
      >
        {t('templateEditor.conflict.reload')}
      </button>
    </div>
  );
}
