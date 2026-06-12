import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';
import { PageHeader, Text } from '@/components/ui';
import { DashboardGrid } from './DashboardGrid';
import { RefreshedStamp } from './RefreshedStamp';
import { TimeRangeSelector } from './TimeRangeSelector';
import { useDashboardRange } from './hooks/useDashboardRange';
import { useDashboardKpis } from '@/api/dashboard/useDashboardKpis';
import { KpiStrip } from './widgets/KpiStrip/KpiStrip';
import { ThroughputChart } from './widgets/ThroughputChart/ThroughputChart';
import { ConnectorHealthDonut } from './widgets/ConnectorHealthDonut/ConnectorHealthDonut';
import { ConnectorStatusTable } from './widgets/ConnectorStatusTable/ConnectorStatusTable';
import { RecentAlerts } from './widgets/RecentAlerts/RecentAlerts';
import { SuccessHeatmap } from './widgets/SuccessHeatmap/SuccessHeatmap';
import { TopFlows } from './widgets/TopFlows/TopFlows';

export function HomePage() {
  const { t } = useTranslation('common');
  const orgId = useActiveOrgId() ?? '';
  const hasDashboardView = useAuthStore((s) => s.hasPermission(orgId || null, PermissionENUM.DASHBOARD_VIEW));
  const [range, setRange] = useDashboardRange();
  // Subscribe to the KPI query here so RefreshedStamp reflects the real last
  // data-fetch timestamp rather than component-mount time (web-27-F6). React
  // Query deduplicates the network request — KpiStrip's own useDashboardKpis
  // call shares the same cache entry, so no extra fetch is issued.
  const { dataUpdatedAt } = useDashboardKpis(orgId || '', range);

  if (!orgId) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Text>{t('home.selectOrg')}</Text>
      </div>
    );
  }

  if (!hasDashboardView) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <PageHeader title={t('nav.dashboard')} />
        <Text>{t('home.askAdmin')}</Text>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-6">
      <PageHeader
        title={t('nav.home')}
        actions={
          <div className="flex items-center gap-3">
            <RefreshedStamp dataUpdatedAt={dataUpdatedAt} />
            <TimeRangeSelector value={range} onChange={setRange} />
          </div>
        }
      />

      <DashboardGrid
        kpiStrip={<KpiStrip orgId={orgId} range={range} />}
        throughput={<ThroughputChart orgId={orgId} range={range} />}
        connectorHealth={<ConnectorHealthDonut orgId={orgId} range={range} />}
        connectorStatus={<ConnectorStatusTable orgId={orgId} range={range} />}
        recentAlerts={<RecentAlerts orgId={orgId} />}
        topFlows={<TopFlows orgId={orgId} range={range} />}
        successHeatmap={<SuccessHeatmap orgId={orgId} />}
      />
    </div>
  );
}
