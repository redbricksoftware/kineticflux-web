import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { client } from '@/api/client';
import type {
  AdminUserSummary,
  ListUsersParams,
  PaginatedEnvelope,
} from './types';

export function useListUsers(params: ListUsersParams) {
  const queryParams: Record<string, string> = {};
  if (params.search) queryParams.search = params.search;
  if (typeof params.page === 'number') queryParams.page = String(params.page);
  if (typeof params.pageSize === 'number') queryParams.pageSize = String(params.pageSize);
  if (params.status) queryParams.status = params.status;
  if (params.platformRole) queryParams.platformRole = params.platformRole;

  return useQuery({
    queryKey: ['admin', 'users', params],
    queryFn: async () =>
      (
        await client.get<PaginatedEnvelope<AdminUserSummary>>('/admin/users', {
          params: queryParams,
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}
