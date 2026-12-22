import { useQuery } from '@tanstack/react-query';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';

export const flowsQueryKey = (orgId: string) => ['flows', orgId] as const;

// Hard bound on how many pages we'll follow, purely as a defensive guard
// against a server bug that never returns a null cursor. svc caps each page
// at MAX_LIST_FLOWS (200), so this covers up to 5000 flows for one org.
const MAX_PAGES = 25;

export function useListFlows(orgId: string) {
  return useQuery({
    queryKey: flowsQueryKey(orgId),
    queryFn: async (): Promise<FlowRowDTO[]> => {
      // svc paginates this endpoint and returns a `{ items, nextCursor }`
      // envelope (svc flow.controller.ts), NOT a bare array. Every consumer
      // (Sidebar, FlowsListPage, LogsPage's flow filter, RunInspectPage) wants
      // the full flat list for org-scoped lookups/nav rather than a paginated
      // table, so follow nextCursor here and return the concatenated result —
      // WEB-BUG-002: returning only res.data.items silently dropped every
      // flow past the first page for orgs above svc's default page size.
      type FlowsPage = { items: FlowRowDTO[]; nextCursor: string | null };
      const items: FlowRowDTO[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const params: { cursor?: string } | undefined = cursor ? { cursor } : undefined;
        const res: { data: FlowsPage } = await client.get<FlowsPage>(
          `/organizations/${orgId}/flows`,
          { params },
        );
        items.push(...res.data.items);
        cursor = res.data.nextCursor;
        if (!cursor) break;
      }
      return items;
    },
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
    // The Sidebar mounts this on every navigation; without a staleTime the list
    // refetches on each mount/focus. Mutations (create/delete flow) invalidate
    // ['flows', orgId] explicitly, so they still update immediately.
    staleTime: 30_000,
  });
}
