import { createElement } from 'react';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { FlowTodoKindENUM } from '@kineticflux/shared-dto/enums/flowTodoKind.enum';
import { makeAxiosError } from '@/test/makeAxiosError';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient } from '@/api/queryClient';
import { useCreateFlowTodo } from '../useCreateFlowTodo';

const postMock = vi.fn();
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: (...args: unknown[]) => postMock(...args),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const ORG = 'org-1';
const FLOW = 'flow-1';

// Routed through the REAL singleton `queryClient` (not a throwaway local QueryClient)
// so the MutationCache global safety-net (globalMutationOnError, queryClient.ts) is
// actually in the loop — this is what proves the double-toast bug is fixed, not just
// that the hook's own branch logic pushes once in isolation.
function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: queryClient }, children);
}

describe('useCreateFlowTodo', () => {
  beforeEach(() => {
    postMock.mockReset();
    useAlertStore.setState({ alerts: [] });
  });

  it('pushes exactly the limitReached info toast on a 422 cap error (no double toast)', async () => {
    postMock.mockRejectedValueOnce(makeAxiosError(422, { message: 'cap' }));
    const { result } = renderHook(() => useCreateFlowTodo(ORG, FLOW), { wrapper });

    await act(async () => {
      result.current.mutate({ text: 'one more', kind: FlowTodoKindENUM.TODO });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('info');
    expect(alerts[0]!.title).toBe('This flow has reached the 200-item limit.');
  });

  it('pushes the generic error toast (not limitReached) on a non-422 failure', async () => {
    postMock.mockRejectedValueOnce(makeAxiosError(500));
    const { result } = renderHook(() => useCreateFlowTodo(ORG, FLOW), { wrapper });

    await act(async () => {
      result.current.mutate({ text: 'one more', kind: FlowTodoKindENUM.TODO });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    expect(alerts[0]!.title).not.toBe('This flow has reached the 200-item limit.');
  });
});
