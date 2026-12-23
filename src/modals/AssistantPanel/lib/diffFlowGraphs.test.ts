import { describe, it, expect } from 'vitest';
import { diffFlowGraphs } from './diffFlowGraphs';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

const g = (nodes: unknown[], edges: unknown[] = []): FlowGraph => ({ nodes, edges }) as unknown as FlowGraph;
// As svc and the canvas write a step: its values stand beside its component.
const node = (id: string, label: string, fields: Record<string, unknown> = {}) =>
  ({ id, data: { componentId: 'core.http', componentVersion: 1, label, ...fields } });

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

  it('goes one level into an object, and compares the rest as a whole (web-026-06)', () => {
    const pre = g([node('n1', 'Mapper', { config: { mappings: [1], source: { kind: 'sample' } }, tags: ['a'] })]);
    const post = g([node('n1', 'Mapper', { config: { mappings: [1, 2], source: { kind: 'sample' } }, tags: ['b'], errorPolicy: { mode: 'retry' } })]);
    expect(diffFlowGraphs(pre, post).nodesChanged[0]!.fieldChanges).toEqual([
      { field: 'config.mappings', old: [1], new: [1, 2] },
      { field: 'tags', old: ['a'], new: ['b'] },
      { field: 'errorPolicy', old: undefined, new: { mode: 'retry' } },
    ]);
  });

  it('does not take a new version of the component for a change of a value', () => {
    const pre = g([node('n1', 'HTTP', { componentVersion: 1 })]);
    const post = g([node('n1', 'HTTP', { componentVersion: 2 })]);
    expect(diffFlowGraphs(pre, post).nodesChanged).toEqual([]);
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
