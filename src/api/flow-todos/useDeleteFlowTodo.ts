import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { deleteFlowTodo, type FlowTodoItemRead } from '@/api/flow-todos';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { flowTodosQueryKey } from './useFlowTodos';

export function useDeleteFlowTodo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const key = flowTodosQueryKey(orgId, flowId);
  const { t } = useTranslation('errors');
  const push = useAlertStore((s) => s.push);
  return useMutation<void, AxiosError<unknown>, { flowTodoItemId: string }, { prev?: FlowTodoItemRead[] }>({
    mutationFn: ({ flowTodoItemId }) => deleteFlowTodo(orgId, flowId, flowTodoItemId),
    onMutate: async ({ flowTodoItemId }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<FlowTodoItemRead[]>(key);
      qc.setQueryData<FlowTodoItemRead[]>(key, (old) => old?.filter((i) => i.flowTodoItemId !== flowTodoItemId));
      return { prev };
    },
    // Defining onError here takes over toast responsibility from the global
    // MutationCache safety net (see queryClient.ts globalMutationOnError) — that
    // net skips any mutation with its own hook-level onError. Previously this
    // handler only rolled back the optimistic delete and left the failure
    // silent; now it also surfaces it, mirroring useUpdateFlowTodo's onError.
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      push({ variant: 'error', title: messageFor(err, t) });
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}
