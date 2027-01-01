import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { RunInspectCanvas } from '../RunInspectCanvas';

const mockFitView = vi.fn();

vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ children, edges }: { children?: ReactNode; edges?: unknown }) => <div data-testid="react-flow" data-edges={JSON.stringify(edges)}>{children}</div>,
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

describe('RunInspectCanvas edges', () => {
  it('have the colours of this run, not those that were saved with the flow', () => {
    const step = (id: string) => ({ id, position: { x: 0, y: 0 }, data: { componentId: 'generic.http' } });
    const edge = (id: string, source: string, target: string, stroke: string) => ({ id, source, target, data: { kind: 'DATA' }, style: { stroke, strokeWidth: 2 } });
    const snapshot = {
      nodes: [step('a'), step('b'), step('c')],
      edges: [edge('ab', 'a', 'b', '#f59e0b'), edge('bc', 'b', 'c', '#9ca3af')],
      viewport: { x: 0, y: 0, zoom: 1 },
    } as unknown as FlowGraph;
    const results = [{ vertexId: 'a', status: 'BUILT' }, { vertexId: 'b', status: 'BUILT' }, { vertexId: 'c', status: 'FAILED' }] as FlowRunVertexResultDTO[];
    const { getByTestId } = render(<RunInspectCanvas flowSnapshot={snapshot} vertexResults={results} truncated={false} capped={false} onInspect={vi.fn()} />);
    const shown = JSON.parse(getByTestId('react-flow').dataset['edges']!) as { style?: { stroke: string } }[];
    expect(shown.map((e) => e.style?.stroke)).toEqual(['#10b981', '#ef4444']);
  });
});
