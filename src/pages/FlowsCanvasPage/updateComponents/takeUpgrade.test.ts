import { describe, expect, it } from 'vitest';
import type { ComponentUpgrade, StepGraph } from '@/api/flows/componentUpgrade';
import { takeUpgrade, undoUpgrade } from './takeUpgrade';

const node = (id: string, data: object, more = {}) => ({ id, type: 'component', position: { x: 1, y: 2 }, data: { componentId: 'c', ...data }, ...more });
const canvas = (): StepGraph => ({
  nodes: [node('wait', { componentVersion: 1 }, { selected: true, measured: { width: 9 } }), node('mail', { body: '{{wait.data}}' }), node('other', {})],
  edges: [{ id: 'e1', source: 'wait', sourceHandle: 'data', target: 'mail', targetHandle: 'to', selected: true }, { id: 'e2', source: 'mail', target: 'other' }],
}) as never;
/** As over the network: nothing of what was sent is the same object. */
function answerTo(sent: StepGraph): ComponentUpgrade {
  const graph = JSON.parse(JSON.stringify(sent)) as StepGraph;
  graph.nodes[0] = { ...node('wait', { componentVersion: 4 }), position: { x: 0, y: 0 } } as never;
  graph.nodes[1]!.data['body'] = '{{wait.passthrough}}';
  graph.edges[0]!.sourceHandle = 'passthrough';
  return { sent, graph, steps: [] };
}

describe('an update of steps on the canvas (D122)', () => {
  it('takes the content of steps and the ends of wires, and leaves the rest as it is on the canvas', () => {
    const now = canvas();
    const { next, before } = takeUpgrade(now, answerTo(now))!;
    expect(next.nodes[0]).toEqual({ ...now.nodes[0], data: { componentId: 'c', componentVersion: 4 } });
    expect(next.nodes[1]!.data['body']).toBe('{{wait.passthrough}}');
    expect(next.nodes[2]).toBe(now.nodes[2]);
    expect(next.edges).toEqual([{ ...now.edges[0], sourceHandle: 'passthrough' }, now.edges[1]]);
    expect(undoUpgrade(next, before)).toEqual(now);
  });

  it('undoes only what it changed', () => {
    const now = canvas();
    const { next, before } = takeUpgrade(now, answerTo(now))!;
    const moved = { nodes: next.nodes.map((n) => ({ ...n, position: { x: 7, y: 7 } })), edges: next.edges };
    expect(undoUpgrade(moved, before).nodes.map((n) => n.position)).toEqual([{ x: 7, y: 7 }, { x: 7, y: 7 }, { x: 7, y: 7 }]);
  });

  it('takes nothing when a step to be changed is another one by now; the others may change', () => {
    const sent = canvas();
    const answer = answerTo(sent);
    const edited = (id: string) => ({ ...sent, nodes: sent.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, x: 1 } } : n)) });
    expect(takeUpgrade(edited('mail'), answer)).toBeUndefined();
    expect(takeUpgrade(edited('other'), answer)?.next.nodes[2]!.data['x']).toBe(1);
  });
});
