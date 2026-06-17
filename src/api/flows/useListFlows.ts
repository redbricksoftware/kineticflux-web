import { useQuery } from '@tanstack/react-query';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';

export const flowsQueryKey = (orgId: string) => ['flows', orgId] as const;

export function useListFlows(orgId: string) {
  return useQuery({
    queryKey: flowsQueryKey(orgId),
    queryFn: async (): Promise<FlowRowDTO[]> => {
      // svc paginates this endpoint and returns a `{ items, nextCursor }`
      // envelope (svc flow.controller.ts), NOT a bare array. Unwrap `.items`
      // here so every consumer keeps receiving a flat `FlowRowDTO[]`.
      const res = await client.get<{ items: FlowRowDTO[]; nextCursor: string | null }>(
        `/organizations/${orgId}/flows`,
      );
      return res.data.items;
    },
    enabled: Boolean(orgId),
    // The Sidebar mounts this on every navigation; without a staleTime the list
    // refetches on each mount/focus. Mutations (create/delete flow) invalidate
    // ['flows', orgId] explicitly, so they still update immediately.
    staleTime: 30_000,
  });
}
