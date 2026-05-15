import { describe, it, expect } from 'vitest';
import { normalizeFlowForSave } from './normalizeFlowForSave';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';

const baseViewport = { x: 0, y: 0, zoom: 1 };

describe('normalizeFlowForSave', () => {
  it('stamps componentVersion: 1 on component nodes without one', () => {
    const input = {
      nodes: [
        {
          id: 'v1',
          type: 'component',
          position: { x: 0, y: 0 },
          data: { componentId: 'test.x' },
        },
      ],
      edges: [],
      viewport: baseViewport,
    } as unknown as FlowGraph;
    const out = normalizeFlowForSave(input);
    expect((out.nodes[0]!.data as Record<string, unknown>).componentVersion).toBe(1);
  });

  it('leaves an existing componentVersion alone', () => {
    const input = {
      nodes: [
        {
          id: 'v1',
          type: 'component',
          position: { x: 0, y: 0 },
          data: { componentId: 'test.x', componentVersion: 3 },
        },
      ],
      edges: [],
      viewport: baseViewport,
    } as unknown as FlowGraph;
    const out = normalizeFlowForSave(input);
    expect((out.nodes[0]!.data as Record<string, unknown>).componentVersion).toBe(3);
  });

  it('does not add componentVersion to non-component nodes', () => {
    const input = {
      nodes: [
        {
          id: 't1',
          type: 'trigger',
          position: { x: 0, y: 0 },
          data: { triggerId: 'abc' },
        },
      ],
      edges: [],
      viewport: baseViewport,
    } as unknown as FlowGraph;
    const out = normalizeFlowForSave(input);
    expect((out.nodes[0]!.data as Record<string, unknown>).componentVersion).toBeUndefined();
  });

  it('handles empty node list', () => {
    const input = { nodes: [], edges: [], viewport: baseViewport } as unknown as FlowGraph;
    const out = normalizeFlowForSave(input);
    expect(out.nodes).toHaveLength(0);
  });

  it('preserves edges and viewport unchanged', () => {
    const edge = { id: 'e1', source: 'a', target: 'b' };
    const input = {
      nodes: [],
      edges: [edge],
      viewport: { x: 10, y: 20, zoom: 1.5 },
    } as unknown as FlowGraph;
    const out = normalizeFlowForSave(input);
    expect(out.edges).toEqual([edge]);
    expect(out.viewport).toEqual({ x: 10, y: 20, zoom: 1.5 });
  });
});
