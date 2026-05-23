import { useParams } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { OrgBudgetSettingsForm } from './OrgBudgetSettingsForm';
import { OrgCostInsightsDashboard } from './OrgCostInsightsDashboard';

export function UsageAndBudgetPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  if (!orgId) return null;
  const canManageBudget = hasPermission(orgId, PermissionENUM.ORG_BUDGET_MANAGE);
  return (
    <div className="flex flex-col gap-6 p-4">
      {canManageBudget && <OrgBudgetSettingsForm orgId={orgId} />}
      <OrgCostInsightsDashboard orgId={orgId} />
    </div>
  );
}
