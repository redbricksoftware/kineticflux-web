import { useMemo } from 'react';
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
  const { from, to } = useMemo(() => currentMonthRange(), []);

  return (
    <div className="space-y-4">
      <CapProjectionHero orgId={orgId} from={from} to={to} />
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
