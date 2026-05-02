import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { AddMemberPayload, MembershipSummary } from './types';

export function useAddMember(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: AddMemberPayload) =>
      (
        await client.post<MembershipSummary>(
          `/organizations/${orgId}/memberships`,
          payload,
        )
      ).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['organizations', orgId, 'memberships'] });
      // Member count on the org list/detail can change too.
      qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}
