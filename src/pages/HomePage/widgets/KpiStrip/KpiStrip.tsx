import { useTranslation } from 'react-i18next';
import type { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { useDashboardKpis } from '@/api/dashboard/useDashboardKpis';
import { WidgetError } from '@/pages/HomePage/widgets/WidgetCard';
import { KpiCard } from './KpiCard';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

const FORMATTERS = {
  activeConnectors: (n: number) => n.toLocaleString(),
  eventsPerMin: (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 }),
  errorRatePct: (n: number) => `${n.toFixed(2)}%`,
  avgLatencyMs: (n: number) => `${(n / 1000).toFixed(2)}s`,
  slaCompliancePct: (n: number) => `${n.toFixed(2)}%`,
} as const;

export function KpiStrip({ orgId, range }: Props) {
  const { t } = useTranslation('common');
  const query = useDashboardKpis(orgId, range);
  const { data, isError } = query;

  const error = <WidgetError query={query} message={t('dashboard.kpi.errorLoad')} />;
  if (isError && !data) return error;

  return (
    <>
      {error}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(145px,1fr))] gap-3">
        <KpiCard label={t('dashboard.kpi.activeConnectors')} value={data?.activeConnectors} format={FORMATTERS.activeConnectors} />
        <KpiCard label={t('dashboard.kpi.eventsPerMin')} value={data?.eventsPerMin} format={FORMATTERS.eventsPerMin} />
        <KpiCard label={t('dashboard.kpi.errorRate')} value={data?.errorRatePct} format={FORMATTERS.errorRatePct} invertDeltaColor />
        <KpiCard label={t('dashboard.kpi.avgLatency')} value={data?.avgLatencyMs} format={FORMATTERS.avgLatencyMs} invertDeltaColor />
        <KpiCard label={t('dashboard.kpi.slaCompliance')} value={data?.slaCompliancePct} format={FORMATTERS.slaCompliancePct} />
      </div>
    </>
  );
}
