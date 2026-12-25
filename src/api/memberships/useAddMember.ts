import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';
import type { AddMemberPayload, MembershipSummary } from './types';

export function useAddMember(orgId: string) {
  return useInvalidatingMutation(
    async (payload: AddMemberPayload) =>
      (await client.post<MembershipSummary>(`/organizations/${orgId}/memberships`, payload)).data,
    { invalidateKeys: [['organizations', orgId, 'memberships'], ['organizations']] },
  );
}
