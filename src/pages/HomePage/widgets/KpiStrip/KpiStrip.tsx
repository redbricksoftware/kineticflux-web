import { useTranslation } from 'react-i18next';
import type { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { useDashboardKpis } from '@/api/dashboard/useDashboardKpis';
import { WidgetError } from '@/pages/HomePage/widgets/WidgetCard';
import { KpiCard } from './KpiCard';

interface Props {
  orgId: string;
  range: TimeRangeENUM;
}

export function KpiStrip({ orgId, range }: Props) {
  const { t, i18n } = useTranslation('common');
  const locale = i18n.language || undefined;
  const query = useDashboardKpis(orgId, range);
  const { data, isError } = query;

  const formatters = {
    activeConnectors: (n: number) => new Intl.NumberFormat(locale).format(n),
    eventsPerMin: (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n),
    errorRatePct: (n: number) => `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}%`,
    avgLatencyMs: (n: number) => `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 1000)}s`,
    slaCompliancePct: (n: number) => `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}%`,
  };

  const error = <WidgetError query={query} message={t('dashboard.kpi.errorLoad')} />;
  if (isError && !data) return error;

  return (
    <>
      {error}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(145px,1fr))] gap-3">
        <KpiCard label={t('dashboard.kpi.activeConnectors')} value={data?.activeConnectors} format={formatters.activeConnectors} />
        <KpiCard label={t('dashboard.kpi.eventsPerMin')} value={data?.eventsPerMin} format={formatters.eventsPerMin} />
        <KpiCard label={t('dashboard.kpi.errorRate')} value={data?.errorRatePct} format={formatters.errorRatePct} invertDeltaColor />
        <KpiCard label={t('dashboard.kpi.avgLatency')} value={data?.avgLatencyMs} format={formatters.avgLatencyMs} invertDeltaColor />
        <KpiCard label={t('dashboard.kpi.slaCompliance')} value={data?.slaCompliancePct} format={formatters.slaCompliancePct} />
      </div>
    </>
  );
}
