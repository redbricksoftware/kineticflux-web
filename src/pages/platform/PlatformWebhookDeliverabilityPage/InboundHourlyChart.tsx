import { useTranslation } from 'react-i18next';
import type { InboundRollupBucketDTO } from '@/api/platform/platformWebhookDeliverability.types';

interface Props {
  hourly: InboundRollupBucketDTO[];
}

export function InboundHourlyChart({ hourly }: Props) {
  const { t } = useTranslation('platform-webhook-deliverability');
  const maxTotal = Math.max(1, ...hourly.map((b) => b.accepted + b.rejected));
  const hasAny = hourly.some((b) => b.accepted + b.rejected > 0);

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h3 className="mb-3 text-sm font-medium text-fg">{t('inbound.chartTitle')}</h3>
      {!hasAny ? (
        <p className="py-8 text-center text-sm text-muted-fg">{t('inbound.empty')}</p>
      ) : (
        <div className="flex h-32 items-end gap-px">
          {hourly.map((b) => {
            const total = b.accepted + b.rejected;
            const heightPct = total === 0 ? 0 : (total / maxTotal) * 100;
            const acceptedPct = total === 0 ? 0 : (b.accepted / total) * 100;
            return (
              <div
                key={b.hourStart}
                className="relative flex-1"
                style={{ height: `${heightPct}%`, minHeight: total > 0 ? '2px' : 0 }}
                title={t('inbound.chartTooltip', {
                  time: new Date(b.hourStart).toLocaleString(),
                  accepted: b.accepted,
                  rejected: b.rejected,
                })}
              >
                <div className="absolute inset-0 bg-red-500" />
                <div
                  className="absolute inset-x-0 bottom-0 bg-emerald-500"
                  style={{ height: `${acceptedPct}%` }}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
