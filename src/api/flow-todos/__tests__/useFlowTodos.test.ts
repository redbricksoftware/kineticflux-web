import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { FlowTodoItemRead } from '@/api/flow-todos';

const getMock = vi.fn();
vi.mock('@/api/client', () => ({
  client: {
    get: (...args: unknown[]) => getMock(...args),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { useFlowTodos } from '../useFlowTodos';

const ORG = 'org-1';
const FLOW = 'flow-1';

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

describe('useFlowTodos', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  it('fetches the org/flow todos list', async () => {
    const data: FlowTodoItemRead[] = [];
    getMock.mockResolvedValue({ data });
    const qc = makeQC();

    const { result } = renderHook(() => useFlowTodos(ORG, FLOW), { wrapper: makeWrapper(qc) });

    await waitFor(() => expect(result.current.data).toEqual(data));
    expect(getMock).toHaveBeenCalledWith(`/organizations/${ORG}/flows/${FLOW}/todos`);
  });

  it('does not fetch when orgId or flowId is missing', () => {
    const qc = makeQC();
    const { result } = renderHook(() => useFlowTodos('', FLOW), { wrapper: makeWrapper(qc) });
    expect(result.current.isFetching).toBe(false);
    expect(getMock).not.toHaveBeenCalled();
  });

  // Item is shared across every collaborator viewing the flow; unlike the
  // SSE-paired queries that opt out (queryClient.ts's refetchOnWindowFocus:
  // false default), this list has no live stream keeping it fresh, so a
  // background tab must catch up on refocus — mirrors usePendingConsents.
  // refetchOnWindowFocus is an OBSERVER option, not stored on the cached Query,
  // so the only faithful way to assert it is behaviorally: simulate a real
  // blur->focus transition via the documented focusManager test hook and
  // confirm a second GET fires (a plain unfocused->focused no-op call does not
  // register as a transition and would false-negative).
  it('opts into refetchOnWindowFocus (no live stream backs this list)', async () => {
    getMock.mockResolvedValue({ data: [] });
    const qc = makeQC();
    const { result } = renderHook(() => useFlowTodos(ORG, FLOW), { wrapper: makeWrapper(qc) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    getMock.mockClear();

    focusManager.setFocused(false);
    focusManager.setFocused(true);

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));
  });

  // focusManager is a module-level singleton shared with every other test file
  // in this worker — an explicit override left in place would desync it from
  // jsdom's real document.visibilityState for unrelated suites.
  afterEach(() => {
    focusManager.setFocused(undefined);
  });
});
