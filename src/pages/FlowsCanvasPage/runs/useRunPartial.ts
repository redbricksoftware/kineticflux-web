import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';

export interface RunPartialResponse {
  flowRunId: string;
  kind: string;
}

export function useRunPartial(args: { orgId: string; flowId: string }) {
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
  });
}
