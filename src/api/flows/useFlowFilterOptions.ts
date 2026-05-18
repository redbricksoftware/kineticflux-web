import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface FlowFilterOption {
  flowId: string;
  name: string;
  deletedAt: string | null;
}

export function useFlowFilterOptions(organizationId: string) {
  return useQuery({
    queryKey: ['runs', 'flow-filter-options', organizationId],
    queryFn: async (): Promise<FlowFilterOption[]> => {
      const res = await client.get<FlowFilterOption[]>(
        `/organizations/${organizationId}/runs/flow-filter-options`,
      );
      return res.data;
    },
    enabled: Boolean(organizationId),
    staleTime: 60_000,
  });
}
