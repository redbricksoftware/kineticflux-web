import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CursorPage, PlatformAuditLogDTO } from './types';

export interface AuditLogFilters {
  actorUserId?: string;
  targetOrgId?: string;
  action?: string;
  impersonationSessionId?: string;
}

export function useAuditLog(filters: AuditLogFilters = {}) {
  return useInfiniteQuery({
    queryKey: ['platform', 'auditLog', filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await client.get<CursorPage<PlatformAuditLogDTO>>('/platform/audit-log', {
        params: {
          cursor: pageParam ?? undefined,
          limit: 50,
          actorUserId: filters.actorUserId,
          targetOrgId: filters.targetOrgId,
          action: filters.action,
          impersonationSessionId: filters.impersonationSessionId,
        },
      });
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
