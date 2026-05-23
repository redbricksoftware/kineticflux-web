import { useParams } from 'react-router';
import { OrgBudgetStatus, OrgUsageHistory } from '@kineticflux/token-svc-ui';

export function UsageRawEventsPage() {
  const { orgId } = useParams<{ orgId: string }>();
  if (!orgId) return null;
  return (
    <div className="flex flex-col gap-6 p-4">
      <OrgBudgetStatus orgId={orgId} variant="card" />
      <OrgUsageHistory orgId={orgId} pageSize={50} allowExport />
    </div>
  );
}
