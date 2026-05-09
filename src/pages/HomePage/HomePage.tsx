import { useEffect, useRef, useState } from 'react';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';
import { DashboardGrid } from './DashboardGrid';
import { TimeRangeSelector } from './TimeRangeSelector';
import { useDashboardRange } from './hooks/useDashboardRange';
import { useFocusRefetch } from './hooks/useFocusRefetch';
import { KpiStrip } from './widgets/KpiStrip/KpiStrip';
import { ThroughputChart } from './widgets/ThroughputChart/ThroughputChart';
import { ConnectorHealthDonut } from './widgets/ConnectorHealthDonut/ConnectorHealthDonut';
import { ConnectorStatusTable } from './widgets/ConnectorStatusTable/ConnectorStatusTable';
import { RecentAlerts } from './widgets/RecentAlerts/RecentAlerts';
import { TopFlows } from './widgets/TopFlows/TopFlows';

/**
 * Integration dashboard. See
 * `meta/docs/superpowers/specs/2026-05-08-integration-dashboard-v1-design.md`.
 *
 * Replaces the old "What should we get done?" agent-chat placeholder. The
 * dashboard agent chat is a separate future spec — no stub kept here.
 */
export function HomePage() {
  const orgId = useActiveOrgId() ?? '';
  const hasDashboardView = useAuthStore((s) => s.hasPermission(orgId || null, PermissionENUM.DASHBOARD_VIEW));
  const [range, setRange] = useDashboardRange();
  const [refreshedSeconds, setRefreshedSeconds] = useState<number>(0);
  const startedAtRef = useRef<number | null>(null);

  useFocusRefetch(orgId);

  // Bump the "Last refreshed" stamp every 1s while focused. The actual
  // refetches are owned by the per-widget React Query polling. We capture
  // `startedAt` once in a ref (set inside an effect to keep render pure).
  useEffect(() => {
    startedAtRef.current = Date.now();
    const id = window.setInterval(() => {
      if (startedAtRef.current != null) {
        setRefreshedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!orgId) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-sm text-muted-fg">Select an organization to see the dashboard.</p>
      </div>
    );
  }

  if (!hasDashboardView) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <h1 className="mb-1 text-lg font-semibold text-fg">Dashboard</h1>
        <p className="text-sm text-muted-fg">Ask your admin to enable dashboard access.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-fg">Home</h1>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-fg">Refreshed {refreshedSeconds}s ago</span>
          <TimeRangeSelector value={range} onChange={setRange} />
        </div>
      </header>

      <DashboardGrid
        kpiStrip={<KpiStrip orgId={orgId} range={range} />}
        throughput={<ThroughputChart orgId={orgId} range={range} />}
        connectorHealth={<ConnectorHealthDonut orgId={orgId} range={range} />}
        connectorStatus={<ConnectorStatusTable orgId={orgId} range={range} />}
        recentAlerts={<RecentAlerts orgId={orgId} />}
        topFlows={<TopFlows orgId={orgId} range={range} />}
      />
    </div>
  );
}
