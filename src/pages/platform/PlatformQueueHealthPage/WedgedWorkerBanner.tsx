import { useTranslation } from 'react-i18next';
import { Banner } from '@/components/ui';

export function WedgedWorkerBanner({ count, onClick }: { count: number; onClick: () => void }) {
  const { t } = useTranslation('platform-queue-health');
  if (count === 0) return null;
  return (
    // Raw <button> kept: wraps the Banner as a full-width clickable announcement
    // area. There is no intent button variant for a clickable-banner pattern.
    // eslint-disable-next-line no-restricted-syntax
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left"
    >
      <Banner intent="danger" role="alert">
        {t('wedged.banner', { count })}
      </Banner>
    </button>
  );
}
