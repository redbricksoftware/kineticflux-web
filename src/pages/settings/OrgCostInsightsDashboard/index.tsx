import { useMemo } from 'react';
import { useOrgBudgetConfigForOrg } from '@/api/budget';
import { CapProjectionHero } from './CapProjectionHero';
import { CostTrendChart } from './CostTrendChart';
import { TopFlowsCard } from './TopFlowsCard';
import { ViewRawEventsLink } from './ViewRawEventsLink';

interface Props { orgId: string; }

function currentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from: start.toISOString(), to: end.toISOString() };
}

export function OrgCostInsightsDashboard({ orgId }: Props) {
  // Budget config is fetched here so sub-components can share the same query cache entry.
  const { data: budget } = useOrgBudgetConfigForOrg(orgId);

  const { from, to } = useMemo(() => {
    // If we ever have period metadata from budget, use it; otherwise fall back to current month.
    void budget; // referenced to avoid lint warning; budget is used for shared cache priming
    return currentMonthRange();
  }, [budget]);

  return (
    <div className="space-y-4">
      <CapProjectionHero orgId={orgId} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CostTrendChart orgId={orgId} from={from} to={to} />
        </div>
        <TopFlowsCard orgId={orgId} from={from} to={to} />
      </div>
      <div className="text-right">
        <ViewRawEventsLink />
      </div>
    </div>
  );
}
