import { QueryClientProvider } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { OrgEntitlementsCard, OrgMetersUsageCard } from '@redbricksoftware/token-svc-ui';
import { packagePagesQueryClient } from '@/api/queryClient';
import { RequireAuthReady } from '@/auth/guards/RequireAuthReady';
import { CreditMeter } from './CreditMeter';
import { OrgCostInsightsDashboard } from './OrgCostInsightsDashboard';

/**
 * Settings -> Usage: "what did we spend?" Guarded by `ORGANIZATION_READ`, so
 * every org member reaches it.
 *
 * `CreditPolicyForm` deliberately does NOT live here (FLUX-UX-2 ruling #11).
 * Six of its seven fields are PLATFORM_ADMIN-only billing terms, which this
 * page rendered as disabled-but-visible inputs to every member who could read
 * the org. Terms belong on Billing, behind `BILLING_MANAGE`.
 */
export function UsageAndBudgetPage() {
  const { orgId } = useParams<{ orgId: string }>();
  if (!orgId) return null;
  return (
    <div className="flex flex-col gap-6 p-4">
      <CreditMeter orgId={orgId} />
      <OrgCostInsightsDashboard orgId={orgId} />
      <RequireAuthReady>
        <QueryClientProvider client={packagePagesQueryClient}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <OrgMetersUsageCard orgId={orgId} />
            <OrgEntitlementsCard orgId={orgId} />
          </div>
        </QueryClientProvider>
      </RequireAuthReady>
    </div>
  );
}
