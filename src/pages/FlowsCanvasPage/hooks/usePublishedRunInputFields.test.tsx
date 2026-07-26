import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { FlowIoTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { usePublishedRunInputFields } from './usePublishedRunInputFields';

// useFlowTypedInputs reads the live flow_input_trigger node via @xyflow/react's useNodes.
const mockNodes = vi.fn<() => unknown[]>(() => []);
vi.mock('@xyflow/react', () => ({
  useNodes: () => mockNodes(),
}));

// useFlowInterface fetches through client.get — mock the client, not the hook,
// so the real useQuery merge/caching behavior is exercised (mirrors useAssistUndo.test.tsx).
const getMock = vi.fn();
vi.mock('@/api/client', () => ({
  client: { get: (...args: unknown[]) => getMock(...(args as [])) },
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const canvasField = { name: 'canvasOnly', type: FlowIoTypeENUM.STRING, required: true };
// Represents svc's normalized projection of a legacy alias-cased stamped field
// (e.g. a pre-FLOWIO-TYPES row declared type:'boolean') — by the time it reaches
// the browser it is already canonical, per getVersionInterface's projectFieldTypes.
const networkField = { name: 'networkField', type: FlowIoTypeENUM.BOOLEAN, required: false };

function triggerNode(inputs: unknown[]) {
  return { data: { componentId: 'generic.flow_input_trigger', __inputs: inputs } };
}

describe('usePublishedRunInputFields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNodes.mockReturnValue([]);
  });

  it('falls back to canvas-derived fields while the interface fetch has not resolved', () => {
    mockNodes.mockReturnValue([triggerNode([canvasField])]);
    getMock.mockReturnValue(new Promise(() => {})); // never resolves in this test

    const { result } = renderHook(() => usePublishedRunInputFields('org-1', 'flow-1'), { wrapper });

    expect(result.current.inputFields).toEqual([canvasField]);
    expect(result.current.hasTypedInputs).toBe(true);
  });

  it('falls back to canvas-derived fields when the interface fetch fails (e.g. 422 FLOW_NOT_CALLABLE)', async () => {
    mockNodes.mockReturnValue([triggerNode([canvasField])]);
    getMock.mockRejectedValue(new Error('FLOW_NOT_CALLABLE'));

    const { result } = renderHook(() => usePublishedRunInputFields('org-1', 'flow-1'), { wrapper });

    await waitFor(() => expect(getMock).toHaveBeenCalled());
    expect(result.current.inputFields).toEqual([canvasField]);
    expect(result.current.hasTypedInputs).toBe(true);
  });

  it('prefers the normalized network interface once it resolves, overriding canvas data', async () => {
    mockNodes.mockReturnValue([triggerNode([canvasField])]);
    getMock.mockResolvedValue({
      data: { callable: true, inputs: [networkField], outputs: [], hash: 'h' },
    });

    const { result } = renderHook(() => usePublishedRunInputFields('org-1', 'flow-1'), { wrapper });

    await waitFor(() => expect(result.current.inputFields).toEqual([networkField]));
    expect(result.current.hasTypedInputs).toBe(true);
  });

  it('treats a resolved-but-empty interface (no typed inputs) as hasTypedInputs=false, even with stale canvas data', async () => {
    mockNodes.mockReturnValue([triggerNode([canvasField])]);
    getMock.mockResolvedValue({
      data: { callable: true, inputs: [], outputs: [], hash: 'h' },
    });

    const { result } = renderHook(() => usePublishedRunInputFields('org-1', 'flow-1'), { wrapper });

    await waitFor(() => expect(getMock).toHaveBeenCalled());
    await waitFor(() => expect(result.current.hasTypedInputs).toBe(false));
    expect(result.current.inputFields).toEqual([]);
  });
});
