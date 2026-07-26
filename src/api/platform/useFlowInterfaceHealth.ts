import { useInfiniteQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CursorPage } from './types';

/**
 * A published flow whose declared input interface can no longer be turned into
 * a schema. These fail silently — scheduled runs stop firing and the flow's MCP
 * tool disappears — so this list is the only place they surface.
 */
export interface PlatformFlowInterfaceHealthRow {
  organizationId: string;
  organizationName: string;
  externalOrgId: string | null;
  flowId: string;
  flowName: string;
  publishedVersionId: string;
  reason: string;
  detail: string;
  hasEnabledSchedule: boolean;
  affectedMcpServerCount: number;
}

export function useFlowInterfaceHealth() {
  return useInfiniteQuery({
    queryKey: ['platform', 'flow-interface-health'],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await client.get<CursorPage<PlatformFlowInterfaceHealthRow>>(
        '/platform/flow-interface-health',
        { params: { cursor: pageParam ?? undefined, limit: 50 } },
      );
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
