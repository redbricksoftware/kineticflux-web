import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { createFlowTodo, type CreateFlowTodoBody, type FlowTodoItemRead } from '@/api/flow-todos';
import { flowTodosQueryKey } from './useFlowTodos';

export function useCreateFlowTodo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation<FlowTodoItemRead, AxiosError<unknown>, CreateFlowTodoBody>({
    mutationFn: (body) => createFlowTodo(orgId, flowId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowTodosQueryKey(orgId, flowId) });
    },
  });
}
