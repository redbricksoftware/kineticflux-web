import { useTranslation } from 'react-i18next';

/** The fields that are listed but that a run can neither read nor write, and why. */
export function UnusableFields({ names }: { names: string[] }) {
  const { t } = useTranslation('canvas');
  if (names.length === 0) return null;
  return (
    <p className="basis-full px-2 py-1 text-xs text-zinc-500 dark:text-zinc-400">
      {t('dataMapper.unreadableFields', { fields: names.join(', ') })}
    </p>
  );
}
