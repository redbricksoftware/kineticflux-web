import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CursorPage } from './types';

export interface PlatformDriftRow {
  organizationId: string;
  organizationName: string;
  externalOrgId: string | null;
  flowId: string;
  flowName: string;
  vertexId: string;
  componentName: string;
  currentVersion: number;
  latestVersion: number;
  versionsBehind: number;
}

export interface DriftFilters {
  organizationId?: string;
  componentName?: string;
  minVersionsBehind?: number;
}

export function useDrift(filters: DriftFilters = {}) {
  return useInfiniteQuery({
    queryKey: ['platform', 'drift', filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await client.get<CursorPage<PlatformDriftRow>>('/platform/drift', {
        params: {
          cursor: pageParam ?? undefined,
          limit: 50,
          organizationId: filters.organizationId,
          componentName: filters.componentName,
          minVersionsBehind: filters.minVersionsBehind,
        },
      });
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
