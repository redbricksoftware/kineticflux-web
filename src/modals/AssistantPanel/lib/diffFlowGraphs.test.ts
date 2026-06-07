import { describe, it, expect } from 'vitest';
import { diffFlowGraphs } from './diffFlowGraphs';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

const g = (nodes: unknown[], edges: unknown[] = []): FlowGraph => ({ nodes, edges }) as unknown as FlowGraph;
const node = (id: string, label: string, config: Record<string, unknown> = {}) =>
  ({ id, data: { label, config } });

describe('diffFlowGraphs', () => {
  it('reports added and removed nodes by id', () => {
    const pre = g([node('n1', 'HTTP')]);
    const post = g([node('n1', 'HTTP'), node('n2', 'Slack')]);
    const d = diffFlowGraphs(pre, post);
    expect(d.nodesAdded).toEqual([{ id: 'n2', label: 'Slack' }]);
    expect(d.nodesRemoved).toEqual([]);
    const d2 = diffFlowGraphs(post, pre);
    expect(d2.nodesRemoved).toEqual([{ id: 'n2', label: 'Slack' }]);
  });

  it('reports per-field changes on surviving nodes (old -> new)', () => {
    const pre = g([node('n1', 'HTTP', { url: 'a', method: 'GET' })]);
    const post = g([node('n1', 'HTTP', { url: 'b', method: 'GET' })]);
    const d = diffFlowGraphs(pre, post);
    expect(d.nodesChanged).toEqual([
      { id: 'n1', label: 'HTTP', fieldChanges: [{ field: 'url', old: 'a', new: 'b' }] },
    ]);
  });

  it('reports added/removed edges with endpoint labels', () => {
    const pre = g([node('n1', 'HTTP'), node('n2', 'Slack')], []);
    const post = g([node('n1', 'HTTP'), node('n2', 'Slack')], [{ id: 'e1', source: 'n1', target: 'n2' }]);
    const d = diffFlowGraphs(pre, post);
    expect(d.edgesAdded).toEqual([{ id: 'e1', sourceLabel: 'HTTP', targetLabel: 'Slack' }]);
  });

  it('returns all-empty arrays for identical graphs', () => {
    const same = g([node('n1', 'HTTP', { url: 'a' })], [{ id: 'e1', source: 'n1', target: 'n1' }]);
    const d = diffFlowGraphs(same, same);
    expect(d).toEqual({ nodesAdded: [], nodesRemoved: [], nodesChanged: [], edgesAdded: [], edgesRemoved: [] });
  });
});
