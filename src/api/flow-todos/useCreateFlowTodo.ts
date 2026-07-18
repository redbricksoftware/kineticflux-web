import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { createFlowTodo, type CreateFlowTodoBody, type FlowTodoItemRead } from '@/api/flow-todos';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { flowTodosQueryKey } from './useFlowTodos';

export function useCreateFlowTodo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  // Pull both namespaces so messageFor can resolve the errors.* keys (mirrors useRunFlow).
  const { t } = useTranslation(['canvas', 'errors']);
  const push = useAlertStore((s) => s.push);
  return useMutation<FlowTodoItemRead, AxiosError<unknown>, CreateFlowTodoBody>({
    mutationFn: (body) => createFlowTodo(orgId, flowId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowTodosQueryKey(orgId, flowId) });
    },
    // Defining onError here takes over toast responsibility from the global
    // MutationCache safety net (see queryClient.ts globalMutationOnError) — that
    // net skips any mutation with its own hook-level onError, so this handler
    // must cover BOTH the 422 cap case AND everything else (re-emitting the
    // same generic message the global handler would have shown), or non-422
    // failures here would go silently untoasted.
    onError: (err) => {
      if (err.response?.status === 422) {
        push({ variant: 'info', title: t('todos.limitReached') });
        return;
      }
      push({ variant: 'error', title: messageFor(err, t) });
    },
  });
}
