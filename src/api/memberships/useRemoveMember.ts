import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';

export function useRemoveMember(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (membershipId: string) => {
      await client.delete(`/organizations/${orgId}/memberships/${membershipId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['organizations', orgId, 'memberships'] });
      qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}
