import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { updateFlowTodo, type FlowTodoItemRead, type UpdateFlowTodoBody } from '@/api/flow-todos';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { flowTodosQueryKey } from './useFlowTodos';

export interface UpdateFlowTodoVars {
  flowTodoItemId: string;
  body: UpdateFlowTodoBody;
}

export function useUpdateFlowTodo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const key = flowTodosQueryKey(orgId, flowId);
  const { t } = useTranslation('errors');
  const push = useAlertStore((s) => s.push);
  return useMutation<FlowTodoItemRead, AxiosError<unknown>, UpdateFlowTodoVars, { prev?: FlowTodoItemRead[] }>({
    mutationFn: ({ flowTodoItemId, body }) => updateFlowTodo(orgId, flowId, flowTodoItemId, body),
    onMutate: async ({ flowTodoItemId, body }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<FlowTodoItemRead[]>(key);
      qc.setQueryData<FlowTodoItemRead[]>(key, (old) =>
        old?.map((i) => {
          if (i.flowTodoItemId !== flowTodoItemId) return i;
          const next = { ...i };
          if (body.text !== undefined) next.text = body.text;
          if (body.kind !== undefined) next.kind = body.kind;
          if (body.sortOrder !== undefined) next.sortOrder = body.sortOrder;
          if (body.completed === true) next.completedAt = new Date().toISOString();
          if (body.completed === false) {
            next.completedAt = null;
            next.completedByUserId = null;
            next.completedByName = null;
          }
          return next;
        }),
      );
      return { prev };
    },
    // Defining onError here takes over toast responsibility from the global
    // MutationCache safety net (see queryClient.ts globalMutationOnError) — that
    // net skips any mutation with its own hook-level onError. Previously this
    // handler only rolled back the optimistic write and left the failure silent;
    // now it also surfaces it, mirroring useCreateFlowTodo's onError.
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      push({ variant: 'error', title: messageFor(err, t) });
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}
