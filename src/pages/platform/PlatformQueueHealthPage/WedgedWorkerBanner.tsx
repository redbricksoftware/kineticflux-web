import { useTranslation } from 'react-i18next';

export function WedgedWorkerBanner({ count, onClick }: { count: number; onClick: () => void }) {
  const { t } = useTranslation('platform-queue-health');
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded border border-red-400 bg-red-50 px-3 py-2 text-left text-sm text-red-900 hover:bg-red-100"
    >
      {t('wedged.banner', { count })}
    </button>
  );
}
