import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { ReactFlowProvider, useReactFlowStoreApi } from '@xyflow/react';
import { useLayoutEffect, type ReactNode } from 'react';
import { useVertexAnchorPosition } from './useVertexAnchorPosition';

const NODE_V1 = {
  id: 'v-1',
  position: { x: 100, y: 50 },
  data: {},
  measured: { width: 200, height: 80 },
};

// Seeds the xyflow store's `domNode` with a detached (zero-rect) element so
// `flowToScreenPosition` exercises its real transform math instead of the
// "no <ReactFlow> pane mounted" identity fallback it uses when domNode is
// null — mirrors production, where the canvas pane is always mounted.
function DomNodeSeed({ children }: { children: ReactNode }) {
  const storeApi = useReactFlowStoreApi();
  useLayoutEffect(() => {
    storeApi.optionsStore.setState({ domNode: document.createElement('div') });
  }, [storeApi]);
  return <>{children}</>;
}

function wrapperWithNodes(nodes: typeof NODE_V1[]) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ReactFlowProvider initialNodes={nodes}>
        <DomNodeSeed>{children}</DomNodeSeed>
      </ReactFlowProvider>
    );
  };
}

describe('useVertexAnchorPosition', () => {
  it('returns null when no vertex is open', () => {
    const { result } = renderHook(() => useVertexAnchorPosition(null), {
      wrapper: wrapperWithNodes([NODE_V1]),
    });
    expect(result.current).toBeNull();
  });

  it('returns null when the open vertex has no matching node (not yet mounted)', () => {
    const { result } = renderHook(() => useVertexAnchorPosition('missing'), {
      wrapper: wrapperWithNodes([NODE_V1]),
    });
    expect(result.current).toBeNull();
  });

  it('computes the clamped screen position of the node top-right corner at identity viewport', () => {
    const { result } = renderHook(() => useVertexAnchorPosition('v-1'), {
      wrapper: wrapperWithNodes([NODE_V1]),
    });
    // Identity transform ([0,0,1]) → screen position equals the flow anchor:
    // (100+200, 50).
    expect(result.current).toEqual({ x: 300, y: 50 });
  });

  it('tracks pan/zoom — updates when the viewport transform changes', () => {
    const { result } = renderHook(
      () => ({ anchor: useVertexAnchorPosition('v-1'), storeApi: useReactFlowStoreApi() }),
      { wrapper: wrapperWithNodes([NODE_V1]) },
    );
    expect(result.current.anchor).toEqual({ x: 300, y: 50 });

    act(() => {
      // Simulate a pan+zoom by writing the transform directly to the xyflow
      // store (setViewport() no-ops without a mounted panZoom instance).
      result.current.storeApi.viewportStore.setState({ transform: [-50, -20, 2] });
    });

    // screen = flow * zoom + translate → (300*2 - 50, 50*2 - 20)
    expect(result.current.anchor).toEqual({ x: 550, y: 80 });
  });

  it('tracks vertex movement — updates when the node is dragged to a new position', () => {
    const { result } = renderHook(
      () => ({ anchor: useVertexAnchorPosition('v-1'), storeApi: useReactFlowStoreApi() }),
      { wrapper: wrapperWithNodes([NODE_V1]) },
    );
    expect(result.current.anchor).toEqual({ x: 300, y: 50 });

    act(() => {
      // Call the store's setNodes action directly (bypassing the
      // ReactFlowInstance.setNodes batching queue, which only drains via a
      // mounted <ReactFlow> — this exercises the same adoptUserNodes() path
      // a real drag goes through).
      result.current.storeApi.optionsStore.getState().setNodes([{ ...NODE_V1, position: { x: 400, y: 200 } }]);
    });

    expect(result.current.anchor).toEqual({ x: 600, y: 200 });
  });
});
