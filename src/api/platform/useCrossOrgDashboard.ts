import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { client } from '@/api/client';

export type DashboardWindow = '24h' | '7d' | '30d';

export interface CrossOrgDashboard {
  kpis: {
    runsTotal: number;
    runsFailed: number;
    activeOrgs: number;
    totalOrgs: number;
    runP95Ms: number;
  };
  runsOverTime: Array<{ at: string; success: number; failure: number }>;
  topOrgs: Array<{
    organizationId: string;
    name: string;
    externalOrgId: string | null;
    runsTotal: number;
    runsFailed: number;
    runP95Ms: number;
  }>;
}

export function useCrossOrgDashboard(window: DashboardWindow = '24h') {
  return useQuery({
    queryKey: ['platform', 'dashboard', window],
    queryFn: async () => {
      const r = await client.get<CrossOrgDashboard>('/platform/dashboard', { params: { window } });
      return r.data;
    },
    // Keep the prior window's data on screen while a new window loads (mirrors
    // useListRuns). `isLoading` then fires only on the initial mount, so
    // switching the window no longer unmounts the page to a spinner and drops
    // focus; `isFetching` drives the subtle in-place busy affordance instead.
    placeholderData: keepPreviousData,
  });
}
