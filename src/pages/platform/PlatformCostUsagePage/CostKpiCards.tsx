import { useTranslation } from 'react-i18next';
import type { PlatformCostUsageKpiDTO } from '@/api/platform/platformCostUsage.types';
import { UsdTotal } from '@/components/common/UsdTotal';
import { formatDurationMs } from '@/lib/format/duration';

interface Props {
  kpi: PlatformCostUsageKpiDTO;
  /** Events of the last 24 hours that the spend leaves out. */
  unknownCostEvents: number;
}

export function CostKpiCards({ kpi, unknownCostEvents }: Props) {
  const { t } = useTranslation('platform-cost-usage');
  const cards = [
    { label: t('kpi.totalSpend'), value: <UsdTotal cents={kpi.totalSpend24hCents} unknownEvents={unknownCostEvents} /> },
    { label: t('kpi.totalCompute'), value: formatDurationMs(kpi.totalComputeMs24h) },
    { label: t('kpi.activeOrgs'), value: kpi.activeOrgs24h.toLocaleString() },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {cards.map((c) => (
        <div key={c.label} className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs uppercase tracking-wider text-muted-fg">{c.label}</p>
          <p className="mt-1 text-2xl font-semibold text-fg">{c.value}</p>
        </div>
      ))}
    </div>
  );
}
