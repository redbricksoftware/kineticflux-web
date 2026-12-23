import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { runListsFilter } from '@/api/runs/useListRuns';
import { detailWithNamesOf, messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

export interface RunPartialResponse {
  flowRunId: string;
  kind: string;
}

export function useRunPartial(args: { orgId: string; flowId: string }) {
  const { t } = useTranslation(['runs', 'errors']);
  const push = useAlertStore((s) => s.push);
  const qc = useQueryClient();
  return useMutation<
    RunPartialResponse,
    AxiosError<unknown>,
    { targetVertexId: string; reuseStrategy?: 'REUSE' | 'RERUN_ALL' }
  >({
    mutationFn: async (input) => {
      const body: Record<string, unknown> = { targetVertexId: input.targetVertexId };
      if (input.reuseStrategy) body.reuseStrategy = input.reuseStrategy;
      const res = await client.post<RunPartialResponse>(
        `/organizations/${args.orgId}/flows/${args.flowId}/runs/partial`,
        body,
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries(runListsFilter(args.orgId)),
    // web-24-F1: surface partial-run creation failures (budget-cap 422, RBAC 403,
    // validation 422, 5xx) as a toast so the operator is not left with a dead
    // 'Run this node' button and zero feedback.
    onError: (err) => {
      push({
        variant: 'error',
        title: messageFor(err, t),
        description: detailWithNamesOf(err),
      });
    },
  });
}
