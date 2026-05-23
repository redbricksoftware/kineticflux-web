import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '../client';
import type {
  OrgBudgetConfigDTO,
  UpdateOrgBudgetConfigDTO,
} from '@kineticflux/shared-dto/dist/token-svc/budgetConfig.dto';

export function useOrgBudgetConfigForOrg(orgId: string) {
  return useQuery<OrgBudgetConfigDTO | null>({
    queryKey: ['org', orgId, 'budget-config'],
    queryFn: async () => {
      try {
        const res = await client.get<OrgBudgetConfigDTO>(
          `/organizations/${orgId}/token-svc/budget-config`,
        );
        return res.data;
      } catch (err) {
        const status = (err as { response?: { status?: number } }).response?.status;
        if (status === 404) return null;
        throw err;
      }
    },
    enabled: !!orgId,
  });
}

export function useUpdateOrgBudgetConfigForOrg(orgId: string) {
  const qc = useQueryClient();
  return useMutation<OrgBudgetConfigDTO, unknown, UpdateOrgBudgetConfigDTO>({
    mutationFn: async (body) => {
      const res = await client.put<OrgBudgetConfigDTO>(
        `/organizations/${orgId}/token-svc/budget-config`,
        body,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['org', orgId, 'budget-config'] });
    },
  });
}
