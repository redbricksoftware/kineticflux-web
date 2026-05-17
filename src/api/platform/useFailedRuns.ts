import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CursorPage } from './types';

export type RunsWindow = '24h' | '7d' | '30d';

export interface PlatformFailedRunRow {
  flowRunId: string;
  organizationId: string;
  organizationName: string;
  externalOrgId: string | null;
  flowId: string;
  flowName: string;
  status: 'FAILED';
  startedAt: string;
  finishedAt: string | null;
  // TODO: migrate PlatformFailedRunRowDTO into shared-dto so the error shape is co-located with the backend DTO
  error: { type: string | null; message: string | null } | null;
}

export interface FailedRunsFilters {
  window?: RunsWindow;
  organizationId?: string;
}

export function useFailedRuns(filters: FailedRunsFilters = {}) {
  return useInfiniteQuery({
    queryKey: ['platform', 'failedRuns', filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await client.get<CursorPage<PlatformFailedRunRow>>('/platform/runs/failed', {
        params: {
          cursor: pageParam ?? undefined,
          limit: 50,
          window: filters.window ?? '24h',
          organizationId: filters.organizationId,
        },
      });
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
