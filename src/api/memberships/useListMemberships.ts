import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { client } from '@/api/client';
import { normalizeEnvelope, type PaginatedEnvelope } from '@/api/lib/list-envelope';
import type { ListMembershipsParams, MembershipSummary } from './types';

interface RawOrgMembership {
  roleMembershipId: string;
  userId: string;
  user?: { userId: string; emailOrUserName: string; name: string; isAccountActive: boolean };
  roleId: string;
  role?: { roleId: string; roleENUM: RoleENUM | null; name: string };
  organizationId: string | null;
  isActive: boolean;
  createdAt?: string | null;
  standardFields?: { createdDate?: string };
}

function adaptMembership(raw: RawOrgMembership): MembershipSummary {
  return {
    roleMembershipId: raw.roleMembershipId,
    userId: raw.userId,
    name: raw.user?.name ?? '',
    emailOrUserName: raw.user?.emailOrUserName ?? '',
    roleENUM: raw.role?.roleENUM ?? RoleENUM.MEMBER,
    isActive: raw.isActive,
    createdAt: raw.createdAt ?? raw.standardFields?.createdDate ?? '',
  };
}

export function useListMemberships(params: ListMembershipsParams) {
  const { orgId, ...rest } = params;
  const queryParams: Record<string, string> = {};
  if (rest.search) queryParams.search = rest.search;
  if (rest.role) queryParams.role = rest.role;
  if (typeof rest.page === 'number') queryParams.page = String(rest.page);
  if (typeof rest.pageSize === 'number') queryParams.pageSize = String(rest.pageSize);

  return useQuery({
    queryKey: ['organizations', orgId, 'memberships', rest],
    enabled: Boolean(orgId),
    queryFn: async (): Promise<PaginatedEnvelope<MembershipSummary>> => {
      const res = await client.get(`/organizations/${orgId}/memberships`, { params: queryParams });
      return normalizeEnvelope(res.data, adaptMembership);
    },
    placeholderData: keepPreviousData,
  });
}
