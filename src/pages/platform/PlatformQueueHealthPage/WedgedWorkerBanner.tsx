import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner } from '@/components/ui';

export function WedgedWorkerBanner({
  count,
  onClick,
  triggerRef,
}: {
  count: number;
  onClick: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation('platform-queue-health');
  if (count === 0) return null;
  return (
    // Raw <button> kept: wraps the Banner as a full-width clickable announcement
    // area. There is no intent button variant for a clickable-banner pattern.
    // eslint-disable-next-line no-restricted-syntax
    <button
      ref={triggerRef}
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
