import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';
import type {
  OrganizationInvitationListResponse,
  OrganizationInvitationMutationResponse,
} from './types';

export const orgInvitationsQueryKey = (orgId: string) =>
  ['organizations', orgId, 'invitations'] as const;

export function useListOrganizationInvitations(orgId: string, enabled = true) {
  return useQuery({
    queryKey: orgInvitationsQueryKey(orgId),
    queryFn: async () => {
      const res = await client.get<OrganizationInvitationListResponse>(
        `/organizations/${encodeURIComponent(orgId)}/invitations`,
      );
      return res.data;
    },
    enabled: Boolean(orgId) && enabled,
  });
}

export function useCreateOrganizationInvitation(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { email: string; roleENUM: RoleENUM }) => {
      const res = await client.post<OrganizationInvitationMutationResponse>(
        `/organizations/${encodeURIComponent(orgId)}/invitations`,
        body,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgInvitationsQueryKey(orgId) });
    },
  });
}

export function useResendOrganizationInvitation(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (invitationId: string) => {
      const res = await client.post<OrganizationInvitationMutationResponse>(
        `/organizations/${encodeURIComponent(orgId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgInvitationsQueryKey(orgId) });
    },
  });
}

export function useWithdrawOrganizationInvitation(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (invitationId: string) => {
      await client.delete(
        `/organizations/${encodeURIComponent(orgId)}/invitations/${encodeURIComponent(invitationId)}`,
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgInvitationsQueryKey(orgId) });
    },
  });
}
