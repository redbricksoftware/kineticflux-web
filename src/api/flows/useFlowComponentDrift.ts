import { useQuery } from '@tanstack/react-query';
import type { FlowComponentDriftReportDTO } from '@kineticflux/shared-dto/components/component-drift.dto';
import { client } from '@/api/client';

export const flowComponentDriftQueryKey = (orgId: string, flowId: string) =>
  ['org', orgId, 'flow', flowId, 'component-drift'] as const;

export function useFlowComponentDrift(orgId: string, flowId: string, enabled = true) {
  return useQuery({
    queryKey: flowComponentDriftQueryKey(orgId, flowId),
    queryFn: async (): Promise<FlowComponentDriftReportDTO> => {
      const res = await client.get<FlowComponentDriftReportDTO>(
        `/organizations/${orgId}/flows/${flowId}/component-drift`,
      );
      return res.data;
    },
    // Guard against empty orgId/flowId to avoid sending a malformed URL
    // (GET /organizations//flows//component-drift → 404).
    enabled: enabled && Boolean(orgId && flowId),
    staleTime: 0,
  });
}
