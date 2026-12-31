import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { runListsFilter } from '@/api/runs/useListRuns';
import { detailWithNamesOf, messageFor, httpStatusOf, localizedServerMessageOf } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

export interface RunFlowInput {
  inputs?: Record<string, unknown>;
  priorityTier?: string;
  mode?: 'test' | 'prod';
  triggeredBy?: RunTriggerENUM;
}

export interface RunFlowResult {
  flowRunId: string;
}

export function useRunFlow(orgId: string, flowId: string) {
  // Pull both namespaces so messageFor can resolve the errors.* keys.
  const { t } = useTranslation(['runs', 'errors']);
  const push = useAlertStore((s) => s.push);
  const qc = useQueryClient();
  return useMutation<RunFlowResult, AxiosError<unknown>, RunFlowInput>({
    mutationFn: async (body: RunFlowInput) => {
      const res = await client.post<RunFlowResult>(
        `/organizations/${orgId}/flows/${flowId}/runs`,
        body,
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries(runListsFilter(orgId)),
    // web-20-F1 / web-20-F2: surface run-creation failures (budget-cap 422, RBAC 403,
    // validation 422, 5xx) as a toast so the user is not left with a dead button and
    // no feedback. The global MutationCache.onError skips this hook because onError is
    // defined here — no double-toast.
    //
    // BUG-QA-4: two gaps closed here.
    //  1. `messageFor` only prefers a server-authored message for 4xx, so a 5xx
    //     collapsed to the generic "the server ran into a problem" copy — which
    //     threw away deliberate, actionable svc messages. The observed case was
    //     a 503 BUDGET_CHECK_UNAVAILABLE ("Billing service is temporarily
    //     unavailable — please try again in a moment"): retryable, and the user
    //     had no way to know that.
    //  2. The toast auto-dismissed after the default 4s. Failing to START a run
    //     is consequential and easy to miss (the QA sweep recorded it as "zero
    //     feedback"), so it stays until dismissed — same treatment reportError
    //     gives its toasts.
    // web QA P2 follow-up: `structuredServerMessageOf` surfaced svc's raw
    // (English-only) message string, which violated the project's every-
    // string-is-i18n rule. `localizedServerMessageOf` prefers a translated
    // `errors:*` key for codes that have one (BUDGET_CHECK_UNAVAILABLE is the
    // first) and only falls back to the raw server string for codes without
    // a key yet.
    onError: (err) => {
      const status = httpStatusOf(err);
      const serverMessage =
        status !== undefined && status >= 500 ? localizedServerMessageOf(err, t) : undefined;
      push({
        variant: 'error',
        title: serverMessage ?? messageFor(err, t),
        description: detailWithNamesOf(err),
        ttl: null,
      });
    },
  });
}
