import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';

// TODO: migrate PlatformRunDetail into shared-dto once the svc DTO is stable
export interface PlatformRunDetail {
  flowRunId: string;
  organizationId: string;
  organizationName: string;
  externalOrgId: string | null;
  flowId: string;
  flowName: string;
  flowVersionId: string | null;
  status: RunStatusENUM;
  triggeredBy: RunTriggerENUM;
  enqueuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  attempt: number;
  maxRetries: number;
  totalCostMicros: string;
  error: { type: string | null; message: string | null } | null;
}

export function usePlatformRun(flowRunId: string | undefined) {
  return useQuery({
    queryKey: ['platform', 'run', flowRunId],
    queryFn: async () => {
      const r = await client.get<PlatformRunDetail>(`/platform/runs/${flowRunId}`);
      return r.data;
    },
    enabled: Boolean(flowRunId),
  });
}
