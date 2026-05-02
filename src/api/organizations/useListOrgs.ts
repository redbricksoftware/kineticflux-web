import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { client } from '@/api/client';
import type {
  ListOrgsParams,
  OrganizationSummary,
  PaginatedEnvelope,
} from './types';

export function useListOrgs(params: ListOrgsParams) {
  const queryParams: Record<string, string> = {};
  if (params.search) queryParams.search = params.search;
  if (typeof params.page === 'number') queryParams.page = String(params.page);
  if (typeof params.pageSize === 'number') queryParams.pageSize = String(params.pageSize);
  if (params.isActive) queryParams.isActive = params.isActive;

  return useQuery({
    queryKey: ['organizations', params],
    queryFn: async () =>
      (
        await client.get<PaginatedEnvelope<OrganizationSummary>>('/organizations', {
          params: queryParams,
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}
