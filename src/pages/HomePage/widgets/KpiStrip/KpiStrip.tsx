import { useTranslation } from 'react-i18next';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useDashboardKpis } from '@/api/dashboard/useDashboardKpis';
import { ErrorBanner } from '@/pages/HomePage/widgets/WidgetCard';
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
  const { data, isError, refetch } = useDashboardKpis(orgId, range);

  if (isError) {
    return <ErrorBanner onRetry={() => void refetch()} message={t('dashboard.kpi.errorLoad')} />;
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      <KpiCard label={t('dashboard.kpi.activeConnectors')} value={data?.activeConnectors} format={FORMATTERS.activeConnectors} />
      <KpiCard label={t('dashboard.kpi.eventsPerMin')} value={data?.eventsPerMin} format={FORMATTERS.eventsPerMin} />
      <KpiCard label={t('dashboard.kpi.errorRate')} value={data?.errorRatePct} format={FORMATTERS.errorRatePct} invertDeltaColor />
      <KpiCard label={t('dashboard.kpi.avgLatency')} value={data?.avgLatencyMs} format={FORMATTERS.avgLatencyMs} invertDeltaColor />
      <KpiCard label={t('dashboard.kpi.slaCompliance')} value={data?.slaCompliancePct} format={FORMATTERS.slaCompliancePct} />
    </div>
  );
}
