import { useTranslation } from 'react-i18next';
import type { VendorKpiDTO } from '@/api/platform/platformConnectorVendorHealth.types';

interface Props {
  kpi: VendorKpiDTO;
}

function pct(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`;
}

export function VendorKpiCards({ kpi }: Props) {
  const { t } = useTranslation('platform-connector-vendor-health');
  const cards = [
    { label: t('kpi.totalCalls'), value: kpi.totalCalls.toLocaleString(), sub: null },
    { label: t('kpi.totalErrors'), value: kpi.totalErrors.toLocaleString(), sub: null },
    { label: t('kpi.errorRate'), value: pct(kpi.errorRate), sub: null },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {cards.map((c) => (
        <div key={c.label} className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs uppercase tracking-wider text-muted-fg">{c.label}</p>
          <p className="mt-1 text-2xl font-semibold text-fg">{c.value}</p>
          {c.sub && <p className="mt-0.5 text-xs text-muted-fg">{c.sub}</p>}
        </div>
      ))}
    </div>
  );
}
