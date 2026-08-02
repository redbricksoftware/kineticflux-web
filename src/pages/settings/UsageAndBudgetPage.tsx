import { useParams } from 'react-router';
import { CreditMeter } from './CreditMeter';
import { CreditPolicyForm } from './CreditPolicyForm';
import { OrgCostInsightsDashboard } from './OrgCostInsightsDashboard';

export function UsageAndBudgetPage() {
  const { orgId } = useParams<{ orgId: string }>();
  if (!orgId) return null;
  return (
    <div className="flex flex-col gap-6 p-4">
      <CreditMeter orgId={orgId} />
      <CreditPolicyForm orgId={orgId} />
      <OrgCostInsightsDashboard orgId={orgId} />
    </div>
  );
}
