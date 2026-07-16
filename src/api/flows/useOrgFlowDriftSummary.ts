import { useQuery } from '@tanstack/react-query';
import type { OrgFlowDriftSummaryDTO, OrgFlowDriftSummaryRow } from '@kineticflux/shared-dto/components/component-drift.dto';
import { client } from '@/api/client';

export const orgFlowDriftSummaryQueryKey = (orgId: string) => ['org', orgId, 'flow-drift-summary'] as const;

/** Per-flow drift summary for the whole org, reshaped to a Map for O(1) row lookup. */
export function useOrgFlowDriftSummary(orgId: string) {
  return useQuery({
    queryKey: orgFlowDriftSummaryQueryKey(orgId),
    queryFn: async (): Promise<Map<string, OrgFlowDriftSummaryRow>> => {
      const res = await client.get<OrgFlowDriftSummaryDTO>(`/organizations/${orgId}/flow-drift-summary`);
      return new Map(res.data.items.map((r) => [r.flowId, r]));
    },
    enabled: Boolean(orgId),
    // Drift only changes on flow edit/publish or a deploy shipping new manifests.
    staleTime: 60_000,
  });
}
