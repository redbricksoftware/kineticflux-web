import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { OrganizationDetail, UpdateOrgPayload } from './types';

export function useUpdateOrg(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UpdateOrgPayload) =>
      (await client.patch<OrganizationDetail>(`/organizations/${orgId}`, payload)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['organizations', orgId] });
      qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}
