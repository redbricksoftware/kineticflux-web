import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';
import type { MembershipSummary, UpdateMembershipPayload } from './types';

export interface UpdateMembershipArgs {
  membershipId: string;
  patch: UpdateMembershipPayload;
}

export function useUpdateMembership(orgId: string) {
  return useInvalidatingMutation(
    async ({ membershipId, patch }: UpdateMembershipArgs) =>
      (await client.patch<MembershipSummary>(`/organizations/${orgId}/memberships/${membershipId}`, patch)).data,
    { invalidateKeys: [['organizations', orgId, 'memberships'], ['organizations']], useShownByCaller: false },
  );
}
