import { useQuery } from '@tanstack/react-query';
import type { FlowComponentDriftDTO } from '@kineticflux/shared-dto/dist/components/component-drift.dto';
import { client } from '@/api/client';

export const flowComponentDriftQueryKey = (orgId: string, flowId: string) =>
  ['org', orgId, 'flow', flowId, 'component-drift'] as const;

export function useFlowComponentDrift(orgId: string, flowId: string, enabled = true) {
  return useQuery({
    queryKey: flowComponentDriftQueryKey(orgId, flowId),
    queryFn: async (): Promise<FlowComponentDriftDTO> => {
      const res = await client.get<FlowComponentDriftDTO>(
        `/organizations/${orgId}/flows/${flowId}/component-drift`,
      );
      return res.data;
    },
    enabled,
    staleTime: 0,
  });
}
