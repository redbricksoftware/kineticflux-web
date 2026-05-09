import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useDashboardKpis } from '@/api/dashboard/useDashboardKpis';
import { ErrorBanner } from '@/pages/HomePage/widgets/WidgetCard';
import { KpiCard } from './KpiCard';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

const LABELS = {
  activeConnectors: 'Active connectors',
  eventsPerMin: 'Events / min',
  errorRatePct: 'Error rate',
  avgLatencyMs: 'Avg latency',
  slaCompliancePct: 'SLA compliance',
} as const;

const FORMATTERS = {
  activeConnectors: (n: number) => n.toLocaleString(),
  eventsPerMin: (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 }),
  errorRatePct: (n: number) => `${n.toFixed(2)}%`,
  avgLatencyMs: (n: number) => `${(n / 1000).toFixed(2)}s`,
  slaCompliancePct: (n: number) => `${n.toFixed(2)}%`,
} as const;

/**
 * Five-card KPI strip — see spec §5.A widget 1. Refresh on focus + every 30s.
 */
export function KpiStrip({ orgId, range }: Props) {
  const { data, isError, refetch } = useDashboardKpis(orgId, range);

  if (isError) {
    return <ErrorBanner onRetry={() => void refetch()} message="Couldn't load KPIs." />;
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      <KpiCard label={LABELS.activeConnectors} value={data?.activeConnectors} format={FORMATTERS.activeConnectors} />
      <KpiCard label={LABELS.eventsPerMin} value={data?.eventsPerMin} format={FORMATTERS.eventsPerMin} />
      <KpiCard label={LABELS.errorRatePct} value={data?.errorRatePct} format={FORMATTERS.errorRatePct} invertDeltaColor />
      <KpiCard label={LABELS.avgLatencyMs} value={data?.avgLatencyMs} format={FORMATTERS.avgLatencyMs} invertDeltaColor />
      <KpiCard label={LABELS.slaCompliancePct} value={data?.slaCompliancePct} format={FORMATTERS.slaCompliancePct} />
    </div>
  );
}
