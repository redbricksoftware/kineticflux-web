import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

export interface RunFlowInput {
  inputs?: Record<string, unknown>;
  priorityTier?: string;
  mode?: 'test' | 'prod';
}

export interface RunFlowResult {
  flowRunId: string;
}

export function useRunFlow(orgId: string, flowId: string) {
  // Pull both namespaces so messageFor can resolve the errors.* keys.
  const { t } = useTranslation(['runs', 'errors']);
  const push = useAlertStore((s) => s.push);
  return useMutation<RunFlowResult, AxiosError<unknown>, RunFlowInput>({
    mutationFn: async (body: RunFlowInput) => {
      const res = await client.post<RunFlowResult>(
        `/organizations/${orgId}/flows/${flowId}/runs`,
        body,
      );
      return res.data;
    },
    // web-20-F1 / web-20-F2: surface run-creation failures (budget-cap 422, RBAC 403,
    // validation 422, 5xx) as a toast so the user is not left with a dead button and
    // no feedback. The global MutationCache.onError skips this hook because onError is
    // defined here — no double-toast.
    onError: (err) => {
      push({
        variant: 'error',
        title: messageFor(err, t),
      });
    },
  });
}
