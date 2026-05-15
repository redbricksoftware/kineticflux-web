import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { MiniCanvasNode } from './MiniCanvasNode';
import { PipelineRunContext, type PipelineRunContextValue } from './PipelineRunContext';
import type { VertexStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';

const mockManifest: ComponentManifestDTO = {
  componentId: 'http-call',
  vendor: 'core',
  name: 'http-call',
  displayName: 'HTTP Call',
  description: 'Make an HTTP request.',
  icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [],
  outputs: [],
  assistEnabled: false,
};

vi.mock('@/pages/FlowsCanvasPage/Palette/useComponentManifests', () => ({
  useManifest: () => mockManifest,
  useManifests: () => new Map([[mockManifest.componentId, mockManifest]]),
  useComponentManifests: () => ({ data: [mockManifest] }),
}));

vi.mock('@xyflow/react', () => ({
  Handle: ({ type, position }: { type: string; position: string }) => (
    <div data-testid={`handle-${type}-${position}`} />
  ),
  Position: { Top: 'top', Bottom: 'bottom', Left: 'left', Right: 'right' },
}));

function ctxValue(vertexStatus: ReadonlyMap<string, VertexStatus>): PipelineRunContextValue {
  return {
    testRunId: null,
    runStatus: 'idle',
    isInFlight: false,
    vertexStatus,
    vertexError: new Map(),
    vertexDurationMs: new Map(),
    kickOff: async () => 'run-1',
  };
}

function renderNode(status: VertexStatus | undefined, onSelect = vi.fn()) {
  const vertexStatus = status ? new Map([['v-1', status]]) : new Map();
  return {
    onSelect,
    ...render(
      <PipelineRunContext.Provider value={ctxValue(vertexStatus)}>
        <MiniCanvasNode
          id="v-1"
          data={{ componentId: 'http-call', onSelect }}
          type="miniCanvasNode"
          dragging={false}
          isConnectable={false}
          selected={false}
          zIndex={0}
          positionAbsoluteX={0}
          positionAbsoluteY={0}
          draggable={false}
          selectable
          deletable={false}
        />
      </PipelineRunContext.Provider>,
    ),
  };
}

describe('MiniCanvasNode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applies pending border when no status is present', () => {
    renderNode(undefined);
    const node = screen.getByTestId('mini-canvas-node-v-1');
    expect(node.className).toContain('border-zinc-300');
    expect(node.getAttribute('data-status')).toBe('pending');
  });

  it('applies building border (yellow) on building status', () => {
    renderNode('building');
    const node = screen.getByTestId('mini-canvas-node-v-1');
    expect(node.className).toContain('border-yellow-500');
  });

  it('applies built border (green) on built status', () => {
    renderNode('built');
    expect(screen.getByTestId('mini-canvas-node-v-1').className).toContain('border-green-500');
  });

  it('applies failed border (red) AND shows the warning glyph only on failure', () => {
    renderNode('failed');
    const node = screen.getByTestId('mini-canvas-node-v-1');
    expect(node.className).toContain('border-red-500');
    expect(screen.getByLabelText(/this step failed/i)).toBeInTheDocument();
  });

  it('does NOT show the warning glyph for non-failure states', () => {
    renderNode('built');
    expect(screen.queryByLabelText(/this step failed/i)).not.toBeInTheDocument();
  });

  it('click emits onSelect with the vertex id', async () => {
    const { onSelect } = renderNode('built');
    await userEvent.click(screen.getByTestId('mini-canvas-node-v-1'));
    expect(onSelect).toHaveBeenCalledWith('v-1');
  });
});
