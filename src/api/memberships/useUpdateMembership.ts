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
      void qc.invalidateQueries({ queryKey: ['organizations', orgId, 'memberships'] });
      void qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}
