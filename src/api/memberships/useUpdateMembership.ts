import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { MembershipSummary, UpdateMembershipPayload } from './types';

export interface UpdateMembershipArgs {
  membershipId: string;
  patch: UpdateMembershipPayload;
}

export function useUpdateMembership(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ membershipId, patch }: UpdateMembershipArgs) =>
      (
        await client.patch<MembershipSummary>(
          `/organizations/${orgId}/memberships/${membershipId}`,
          patch,
        )
      ).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['organizations', orgId, 'memberships'] });
      qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}
