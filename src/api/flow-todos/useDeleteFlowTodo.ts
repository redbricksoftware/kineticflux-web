import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { deleteFlowTodo, type FlowTodoItemRead } from '@/api/flow-todos';
import { flowTodosQueryKey } from './useFlowTodos';

export function useDeleteFlowTodo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const key = flowTodosQueryKey(orgId, flowId);
  return useMutation<void, AxiosError<unknown>, { flowTodoItemId: string }, { prev?: FlowTodoItemRead[] }>({
    mutationFn: ({ flowTodoItemId }) => deleteFlowTodo(orgId, flowId, flowTodoItemId),
    onMutate: async ({ flowTodoItemId }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<FlowTodoItemRead[]>(key);
      qc.setQueryData<FlowTodoItemRead[]>(key, (old) => old?.filter((i) => i.flowTodoItemId !== flowTodoItemId));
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
