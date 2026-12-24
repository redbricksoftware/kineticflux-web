import type { Edge } from '@xyflow/react';
import type { ComponentUpgrade, StepGraph, StepNode } from '@/api/flows/componentUpgrade';

/** What an update changed on the canvas, as it was before. */
export interface BeforeUpgrade {
  data: ReadonlyMap<string, StepNode['data']>;
  ends: ReadonlyMap<string, Pick<Edge, 'sourceHandle' | 'targetHandle'>>;
}

/**
 * The steps and wires that the answer of svc changes. Only the content of steps and the ends of
 * wires are taken from it: position, size and selection belong to the canvas. Undefined when a step
 * to be changed is no longer as it was sent.
 */
export function takeUpgrade(canvas: StepGraph, { sent, graph }: ComponentUpgrade): { next: StepGraph; before: BeforeUpgrade } | undefined {
  const wasSent = new Map(sent.nodes.map((node) => [node.id, node.data]));
  const answered = new Map(graph.nodes.map((node) => [node.id, node.data]));
  const wires = new Map(graph.edges.map((edge) => [edge.id, edge]));
  const data = new Map<string, StepNode['data']>();
  const ends = new Map<string, Pick<Edge, 'sourceHandle' | 'targetHandle'>>();

  for (const node of canvas.nodes) {
    const next = answered.get(node.id);
    if (next === undefined || JSON.stringify(next) === JSON.stringify(wasSent.get(node.id))) continue;
    if (node.data !== wasSent.get(node.id)) return undefined;
    data.set(node.id, node.data);
  }
  for (const { id, sourceHandle, targetHandle } of canvas.edges) {
    const next = wires.get(id);
    if (next && ((next.sourceHandle ?? null) !== (sourceHandle ?? null) || (next.targetHandle ?? null) !== (targetHandle ?? null))) ends.set(id, { sourceHandle, targetHandle });
  }
  return {
    next: {
      nodes: canvas.nodes.map((node) => (data.has(node.id) ? { ...node, data: answered.get(node.id)! } : node)),
      edges: canvas.edges.map((edge) => (ends.has(edge.id) ? { ...edge, sourceHandle: wires.get(edge.id)!.sourceHandle, targetHandle: wires.get(edge.id)!.targetHandle } : edge)),
    },
    before: { data, ends },
  };
}

export const undoUpgrade = ({ nodes, edges }: StepGraph, { data, ends }: BeforeUpgrade): StepGraph => ({
  nodes: nodes.map((node) => (data.has(node.id) ? { ...node, data: data.get(node.id)! } : node)),
  edges: edges.map((edge) => (ends.has(edge.id) ? { ...edge, ...ends.get(edge.id) } : edge)),
});
