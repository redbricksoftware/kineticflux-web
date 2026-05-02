import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { client } from '@/api/client';
import type {
  ListMembershipsParams,
  MembershipSummary,
  PaginatedEnvelope,
} from './types';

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
    queryFn: async () =>
      (
        await client.get<PaginatedEnvelope<MembershipSummary>>(
          `/organizations/${orgId}/memberships`,
          { params: queryParams },
        )
      ).data,
    placeholderData: keepPreviousData,
  });
}
