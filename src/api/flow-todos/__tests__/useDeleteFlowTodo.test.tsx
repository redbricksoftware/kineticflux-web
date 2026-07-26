import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { makeAxiosError } from '@/test/makeAxiosError';
import { useAlertStore } from '@/stores/alertStore';
import { useDeleteFlowTodo } from '../useDeleteFlowTodo';
import { flowTodosQueryKey } from '../useFlowTodos';

const deleteMock = vi.fn();
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: (...args: unknown[]) => deleteMock(...args),
  },
}));

const ORG = 'org-1';
const FLOW = 'flow-1';
const item: FlowTodoItemRead = {
  flowTodoItemId: 'item-1', flowId: FLOW, text: 'wire it', kind: 'TODO' as FlowTodoItemRead['kind'],
  sortOrder: 1000, completedAt: null, completedByUserId: null, completedByName: null,
  createdByUserId: 'u1', createdByName: 'Bryce',
  createdAt: '2026-07-16T10:00:00.000Z', updatedAt: '2026-07-16T10:00:00.000Z',
};

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('useDeleteFlowTodo', () => {
  let qc: QueryClient;
  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    qc.setQueryData(flowTodosQueryKey(ORG, FLOW), [item]);
    deleteMock.mockReset();
    useAlertStore.setState({ alerts: [] });
  });

  it('removes the item optimistically', async () => {
    deleteMock.mockReturnValue(new Promise(() => {})); // never resolves — freeze in-flight
    const { result } = renderHook(() => useDeleteFlowTodo(ORG, FLOW), { wrapper: makeWrapper(qc) });
    act(() => { result.current.mutate({ flowTodoItemId: 'item-1' }); });
    await waitFor(() => {
      const cached = qc.getQueryData<FlowTodoItemRead[]>(flowTodosQueryKey(ORG, FLOW));
      expect(cached).toHaveLength(0);
    });
  });

  it('rolls back on error', async () => {
    deleteMock.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useDeleteFlowTodo(ORG, FLOW), { wrapper: makeWrapper(qc) });
    act(() => { result.current.mutate({ flowTodoItemId: 'item-1' }); });
    await waitFor(() => expect(result.current.isError).toBe(true));
    const cached = qc.getQueryData<FlowTodoItemRead[]>(flowTodosQueryKey(ORG, FLOW));
    expect(cached).toHaveLength(1);
  });

  it('surfaces an error toast on rollback instead of failing silently', async () => {
    deleteMock.mockRejectedValue(makeAxiosError(500));
    const { result } = renderHook(() => useDeleteFlowTodo(ORG, FLOW), { wrapper: makeWrapper(qc) });
    act(() => { result.current.mutate({ flowTodoItemId: 'item-1' }); });
    await waitFor(() => expect(result.current.isError).toBe(true));
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
  });
});
