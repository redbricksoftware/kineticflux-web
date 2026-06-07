import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { useAssistUndo } from '../useAssistUndo';
import { useAssistantStore } from '../../../../stores/assistantStore';

// ---------------------------------------------------------------------------
// Mock the assist API module
// ---------------------------------------------------------------------------
vi.mock('../../../../api/assist', () => ({
  fetchUndoAvailability: vi.fn(),
  postUndo: vi.fn(),
}));

import { fetchUndoAvailability, postUndo } from '../../../../api/assist';
import { flowQueryKey } from '../../../../api/flows/useFlow';

// ---------------------------------------------------------------------------
// Fixture data
// ---------------------------------------------------------------------------
const ORG_ID = 'org-1';
const FLOW_ID = 'flow-1';

const fakePreGraph: FlowGraph = { nodes: [], edges: [] };
const fakeCurrentGraph: FlowGraph = { nodes: [], edges: [] };
const fakeRevertedGraph: FlowGraph = { nodes: [{ id: 'v1' } as FlowGraph['nodes'][0]], edges: [] };

const availabilityTrue = {
  available: true,
  messageId: 'm1',
  preGraph: fakePreGraph,
  currentGraph: fakeCurrentGraph,
};

const undoResult = { revertedGraph: fakeRevertedGraph };

// ---------------------------------------------------------------------------
// Wrapper factory — exposes the QueryClient so tests can spy on it
// ---------------------------------------------------------------------------
function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  }
  return { wrapper, qc };
}

// ---------------------------------------------------------------------------
// Reset store + mocks between tests
// ---------------------------------------------------------------------------
beforeEach(() => {
  vi.clearAllMocks();
  useAssistantStore.setState({ latestFlowSnapshot: null });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('useAssistUndo', () => {
  it('returns available + messageId when fetchUndoAvailability resolves with available:true', async () => {
    vi.mocked(fetchUndoAvailability).mockResolvedValueOnce(availabilityTrue);

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAssistUndo(ORG_ID, FLOW_ID), { wrapper });

    await waitFor(() => expect(result.current.available).toBe(true));
    expect(result.current.messageId).toBe('m1');
    expect(result.current.preGraph).toEqual(fakePreGraph);
    expect(result.current.currentGraph).toEqual(fakeCurrentGraph);
  });

  it('defaults available to false before the query resolves', () => {
    // Never resolves — stays pending
    vi.mocked(fetchUndoAvailability).mockReturnValue(new Promise(() => {}));

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAssistUndo(ORG_ID, FLOW_ID), { wrapper });

    expect(result.current.available).toBe(false);
  });

  describe('performUndo (success path)', () => {
    it('calls postUndo, updates the store snapshot, and invalidates both query keys', async () => {
      vi.mocked(fetchUndoAvailability).mockResolvedValue(availabilityTrue);
      vi.mocked(postUndo).mockResolvedValueOnce(undoResult);

      const { wrapper, qc } = makeWrapper();
      const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

      const { result } = renderHook(() => useAssistUndo(ORG_ID, FLOW_ID), { wrapper });
      await waitFor(() => expect(result.current.available).toBe(true));

      await act(async () => {
        await result.current.performUndo();
      });

      // API was called
      expect(postUndo).toHaveBeenCalledWith(ORG_ID, FLOW_ID);

      // Store snapshot was updated with the reverted graph
      await waitFor(() => {
        expect(useAssistantStore.getState().latestFlowSnapshot).toEqual(fakeRevertedGraph);
      });

      // Both query keys were invalidated
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: flowQueryKey(ORG_ID, FLOW_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['assist-undo', ORG_ID, FLOW_ID] });
    });
  });

  describe('performUndo (error/409 path)', () => {
    it('rejects, invalidates availability, and does NOT update the store snapshot', async () => {
      vi.mocked(fetchUndoAvailability).mockResolvedValue(availabilityTrue);

      const conflictError = Object.assign(new Error('Conflict'), {
        response: { data: { code: 'undo_conflict' } },
      });
      vi.mocked(postUndo).mockRejectedValueOnce(conflictError);

      const { wrapper, qc } = makeWrapper();
      const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

      const { result } = renderHook(() => useAssistUndo(ORG_ID, FLOW_ID), { wrapper });
      await waitFor(() => expect(result.current.available).toBe(true));

      await expect(
        act(async () => {
          await result.current.performUndo();
        }),
      ).rejects.toThrow('Conflict');

      // Availability query was invalidated so the button can hide
      await waitFor(() => {
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['assist-undo', ORG_ID, FLOW_ID] });
      });

      // Store snapshot was NOT modified
      expect(useAssistantStore.getState().latestFlowSnapshot).toBeNull();

      // The flow query was NOT invalidated
      expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: flowQueryKey(ORG_ID, FLOW_ID) });
    });
  });

  it('isUndoing reflects mutation pending state', async () => {
    vi.mocked(fetchUndoAvailability).mockResolvedValue(availabilityTrue);

    let resolveUndo!: (v: typeof undoResult) => void;
    vi.mocked(postUndo).mockReturnValueOnce(
      new Promise<typeof undoResult>((res) => {
        resolveUndo = res;
      }),
    );

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAssistUndo(ORG_ID, FLOW_ID), { wrapper });
    await waitFor(() => expect(result.current.available).toBe(true));

    expect(result.current.isUndoing).toBe(false);

    act(() => {
      void result.current.performUndo();
    });

    await waitFor(() => expect(result.current.isUndoing).toBe(true));

    await act(async () => {
      resolveUndo(undoResult);
    });

    await waitFor(() => expect(result.current.isUndoing).toBe(false));
  });
});
