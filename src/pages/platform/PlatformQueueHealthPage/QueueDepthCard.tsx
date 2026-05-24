import { useTranslation } from 'react-i18next';
import type { QueueDepthDTO } from '@/api/platform/platformQueueHealth.types';

export function QueueDepthCard({ queue }: { queue: QueueDepthDTO }) {
  const { t } = useTranslation('platform-queue-health');
  const completedLabel = queue.completedLastHourCappedAt500
    ? `${queue.completedLastHour}+`
    : `${queue.completedLastHour}`;
  return (
    <div className="rounded border border-border bg-card p-3 text-sm">
      <div className="mb-2 font-semibold">{queue.name}</div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        <div className="text-muted-fg">{t('depth.wait')}</div>
        <div className="text-right">{queue.wait}</div>
        <div className="text-muted-fg">{t('depth.active')}</div>
        <div className="text-right">{queue.active}</div>
        <div className="text-muted-fg">{t('depth.delayed')}</div>
        <div className="text-right">{queue.delayed}</div>
        <div className="text-muted-fg">{t('depth.failed')}</div>
        <div className="text-right">{queue.failed}</div>
        <div className="text-muted-fg">{t('depth.completedOneHour')}</div>
        <div className="text-right">{completedLabel}</div>
      </div>
    </div>
  );
}
