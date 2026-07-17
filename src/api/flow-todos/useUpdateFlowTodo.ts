import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { updateFlowTodo, type FlowTodoItemRead, type UpdateFlowTodoBody } from '@/api/flow-todos';
import { flowTodosQueryKey } from './useFlowTodos';

export interface UpdateFlowTodoVars {
  flowTodoItemId: string;
  body: UpdateFlowTodoBody;
}

export function useUpdateFlowTodo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const key = flowTodosQueryKey(orgId, flowId);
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
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}
