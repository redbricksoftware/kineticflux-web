import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CursorPage } from './types';
import type { PlatformEventLogDTO } from '@kineticflux/shared-dto/dist/platform/platformEventLog.dto';

export interface UseEventLogFilters {
  eventName?: string;
  organizationId?: string;
  actorUserId?: string;
  since?: string;
  until?: string;
  redactionStatus?: string;
}

export function useEventLog(filters: UseEventLogFilters = {}) {
  return useInfiniteQuery({
    queryKey: ['platform', 'event-log', filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await client.get<CursorPage<PlatformEventLogDTO>>('/platform/event-log', {
        params: {
          cursor: pageParam ?? undefined,
          limit: 50,
          eventName: filters.eventName,
          organizationId: filters.organizationId,
          actorUserId: filters.actorUserId,
          since: filters.since,
          until: filters.until,
          redactionStatus: filters.redactionStatus,
        },
      });
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
