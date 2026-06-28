import { describe, it, expect } from 'vitest';
import type { FlowEdge } from '@kineticflux/shared-dto/runs/flow.entity';
import { toMiniCanvasEdges } from './miniCanvasEdges';

describe('toMiniCanvasEdges', () => {
  it('nulls per-port handle refs so edges bind to the mini node default handles', () => {
    // Real editor edges reference named handles (manifest port names). The mini
    // node only renders a single default top/bottom handle, so keeping these
    // refs leaves ReactFlow unable to anchor the path and no line is drawn.
    const edges: FlowEdge[] = [
      {
        id: 'e1',
        source: 'webhook',
        target: 'adp',
        sourceHandle: 'result',
        targetHandle: 'config',
      },
    ];

    const result = toMiniCanvasEdges(edges);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'e1',
      source: 'webhook',
      target: 'adp',
      sourceHandle: null,
      targetHandle: null,
      animated: false,
    });
  });

  it('preserves source/target node ids (dagre layout + path anchoring rely on them)', () => {
    const edges: FlowEdge[] = [
      { id: 'a', source: 'n1', target: 'n2' },
      { id: 'b', source: 'n2', target: 'n3', sourceHandle: 'out' },
    ];

    const result = toMiniCanvasEdges(edges);

    expect(result.map((e) => [e.source, e.target])).toEqual([
      ['n1', 'n2'],
      ['n2', 'n3'],
    ]);
  });

  it('returns an empty array for a graph with no edges', () => {
    expect(toMiniCanvasEdges([])).toEqual([]);
  });
});
