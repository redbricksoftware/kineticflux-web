import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { RunInspectCanvas } from '../RunInspectCanvas';

const mockFitView = vi.fn();

vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ children }: { children?: ReactNode }) => <div data-testid="react-flow">{children}</div>,
  ReactFlowProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Background: () => null,
  Controls: () => <div data-testid="react-flow-controls" />,
  MiniMap: () => null,
  useReactFlow: () => ({ fitView: mockFitView }),
}));

vi.mock('@/hooks/useTranslatedManifests', () => ({
  useTranslatedManifests: () => new Map(),
}));

vi.mock('@/canvas/useCanvasColorMode', () => ({
  useCanvasColorMode: () => 'light',
}));

const SNAPSHOT = {
  nodes: [{ id: 'v-fail', position: { x: 0, y: 0 }, data: { componentId: 'generic.http' } }],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
};

describe('RunInspectCanvas selection fit', () => {
  beforeEach(() => {
    mockFitView.mockClear();
  });

  it('focuses the selected vertex with padding and re-fits all nodes when cleared', async () => {
    const { rerender } = render(
      <RunInspectCanvas
        flowSnapshot={SNAPSHOT}
        vertexResults={[]}
        truncated={false}
        capped={false}
        selectedVertexId={null}
        onInspect={vi.fn()}
      />,
    );

    rerender(
      <RunInspectCanvas
        flowSnapshot={SNAPSHOT}
        vertexResults={[]}
        truncated={false}
        capped={false}
        selectedVertexId="v-fail"
        onInspect={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockFitView).toHaveBeenCalledWith(
        expect.objectContaining({
          nodes: [{ id: 'v-fail' }],
          padding: 0.35,
          maxZoom: 1.1,
        }),
      );
    });

    mockFitView.mockClear();
    rerender(
      <RunInspectCanvas
        flowSnapshot={SNAPSHOT}
        vertexResults={[]}
        truncated={false}
        capped={false}
        selectedVertexId={null}
        onInspect={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockFitView).toHaveBeenCalledWith(expect.objectContaining({ padding: '8%' }));
    });
  });

  it('renders fit-view controls', () => {
    const { getByTestId } = render(
      <RunInspectCanvas
        flowSnapshot={SNAPSHOT}
        vertexResults={[]}
        truncated={false}
        capped={false}
        selectedVertexId={null}
        onInspect={vi.fn()}
      />,
    );
    expect(getByTestId('react-flow-controls')).toBeInTheDocument();
  });
});
