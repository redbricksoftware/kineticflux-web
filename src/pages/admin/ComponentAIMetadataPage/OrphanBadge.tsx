import { useTranslation } from 'react-i18next';

export function OrphanBadge() {
  const { t } = useTranslation('admin');
  return (
    <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
      {t('componentAi.orphan')}
    </span>
  );
}
