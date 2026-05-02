import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { client } from '@/api/client';
import { normalizeEnvelope, type PaginatedEnvelope } from '@/api/lib/list-envelope';
import type { ListOrgsParams, OrganizationSummary } from './types';

interface RawOrg {
  organizationId: string;
  name: string;
  slug: string;
  isActive: boolean;
  memberCount?: number;
  createdAt?: string;
  standardFields?: { createdDate?: string };
}

function adaptOrg(raw: RawOrg): OrganizationSummary {
  return {
    organizationId: raw.organizationId,
    name: raw.name,
    slug: raw.slug,
    isActive: raw.isActive,
    memberCount: raw.memberCount ?? 0,
    createdAt: raw.standardFields?.createdDate ?? raw.createdAt ?? '',
  };
}

export function useListOrgs(params: ListOrgsParams) {
  const queryParams: Record<string, string> = {};
  if (params.search) queryParams.search = params.search;
  if (typeof params.page === 'number') queryParams.page = String(params.page);
  if (typeof params.pageSize === 'number') queryParams.pageSize = String(params.pageSize);
  if (params.isActive) queryParams.isActive = params.isActive;

  return useQuery({
    queryKey: ['organizations', params],
    queryFn: async (): Promise<PaginatedEnvelope<OrganizationSummary>> => {
      const res = await client.get('/organizations', { params: queryParams });
      return normalizeEnvelope(res.data, adaptOrg);
    },
    placeholderData: keepPreviousData,
  });
}
