import { useTranslation } from 'react-i18next';
import type { InboundKpiDTO } from '@/api/platform/platformWebhookDeliverability.types';

interface Props {
  kpi: InboundKpiDTO;
}

function pct(n: number, d: number): string {
  if (d === 0) return '0%';
  return `${Math.round((n / d) * 100)}%`;
}

export function InboundKpiCards({ kpi }: Props) {
  const { t } = useTranslation('platform-webhook-deliverability');
  const cards = [
    { label: t('inbound.kpi.total'), value: kpi.total, sub: null as string | null },
    { label: t('inbound.kpi.accepted'), value: kpi.accepted, sub: pct(kpi.accepted, kpi.total) },
    { label: t('inbound.kpi.rejected'), value: kpi.rejected, sub: pct(kpi.rejected, kpi.total) },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {cards.map((c) => (
        <div key={c.label} className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs uppercase tracking-wider text-muted-fg">{c.label}</p>
          <p className="mt-1 text-2xl font-semibold text-fg">{c.value.toLocaleString()}</p>
          {c.sub && <p className="mt-0.5 text-xs text-muted-fg">{c.sub}</p>}
        </div>
      ))}
    </div>
  );
}
