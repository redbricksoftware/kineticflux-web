import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';

export interface RunFlowInput {
  inputs?: Record<string, unknown>;
  priorityTier?: string;
  mode?: 'test' | 'prod';
}

export interface RunFlowResult {
  flowRunId: string;
}

export function useRunFlow(orgId: string, flowId: string) {
  return useMutation<RunFlowResult, AxiosError<unknown>, RunFlowInput>({
    mutationFn: async (body: RunFlowInput) => {
      const res = await client.post<RunFlowResult>(
        `/organizations/${orgId}/flows/${flowId}/runs`,
        body,
      );
      return res.data;
    },
  });
}
