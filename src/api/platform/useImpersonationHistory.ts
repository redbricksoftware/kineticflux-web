import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CursorPage } from './types';
import type { ImpersonationHistoryRowDTO } from '@kineticflux/shared-dto/dist/platform/impersonationSession.dto';

export interface UseImpersonationHistoryFilters {
  adminUserId?: string;
  targetOrgId?: string;
  since?: string;
  until?: string;
}

export interface ImpersonationHistoryListResult {
  items: ImpersonationHistoryRowDTO[];
  nextCursor: string | null;
}

export function useImpersonationHistory(filters: UseImpersonationHistoryFilters = {}) {
  return useInfiniteQuery<ImpersonationHistoryListResult>({
    queryKey: ['platform', 'impersonation', 'history', filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await client.get<CursorPage<ImpersonationHistoryRowDTO>>('/platform/impersonate/history', {
        params: {
          cursor: pageParam ?? undefined,
          limit: 50,
          adminUserId: filters.adminUserId,
          targetOrgId: filters.targetOrgId,
          since: filters.since,
          until: filters.until,
        },
      });
      return {
        items: r.data.items,
        nextCursor: r.data.nextCursor,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
