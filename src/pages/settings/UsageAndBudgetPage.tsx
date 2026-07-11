import { useParams } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { CreditMeter } from './CreditMeter';
import { CreditPolicyForm } from './CreditPolicyForm';
import { OrgBudgetSettingsForm } from './OrgBudgetSettingsForm';
import { OrgCostInsightsDashboard } from './OrgCostInsightsDashboard';

export function UsageAndBudgetPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  if (!orgId) return null;
  const canManageBudget = hasPermission(orgId, PermissionENUM.ORG_BUDGET_MANAGE);
  return (
    <div className="flex flex-col gap-6 p-4">
      <CreditMeter orgId={orgId} />
      <CreditPolicyForm orgId={orgId} />
      {canManageBudget && <OrgBudgetSettingsForm orgId={orgId} />}
      <OrgCostInsightsDashboard orgId={orgId} />
    </div>
  );
}
