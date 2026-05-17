import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface PlatformFlowDetail {
  flowId: string;
  name: string;
  organizationId: string;
  organizationName: string;
  externalOrgId: string | null;
  data: Record<string, unknown> | null;
  updatedAt: string;
}

export function usePlatformFlow(orgId: string, flowId: string) {
  return useQuery({
    queryKey: ['platform', 'flow', orgId, flowId],
    queryFn: async () => {
      const r = await client.get<PlatformFlowDetail>(`/platform/flows/${orgId}/${flowId}`);
      return r.data;
    },
    enabled: !!orgId && !!flowId,
  });
}
