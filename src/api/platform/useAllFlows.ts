import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CursorPage } from './types';

export interface PlatformFlowRow {
  flowId: string;
  name: string;
  organizationId: string;
  organizationName: string;
  externalOrgId: string | null;
  connectorVendors: string[];
  isActive: boolean;
  updatedAt: string;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  lastEditedByUserId: string | null;
  lastEditedByEmail: string | null;
}

export interface AllFlowsFilters {
  organizationId?: string;
  connectorVendor?: string;
  isActive?: boolean;
  search?: string;
}

export function useAllFlows(filters: AllFlowsFilters = {}) {
  return useInfiniteQuery({
    queryKey: ['platform', 'flows', filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await client.get<CursorPage<PlatformFlowRow>>('/platform/flows', {
        params: {
          cursor: pageParam ?? undefined,
          limit: 25,
          organizationId: filters.organizationId,
          connectorVendor: filters.connectorVendor,
          isActive: filters.isActive,
          search: filters.search,
        },
      });
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor,
    // The rows stay until those for the changed filter are there.
    placeholderData: keepPreviousData,
  });
}
