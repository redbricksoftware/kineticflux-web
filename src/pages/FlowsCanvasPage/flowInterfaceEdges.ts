import type { Edge, Node } from '@xyflow/react';

/** Fields of the flow's interface that got another name, or none any more (null), by the name they had. */
export type MovedFields = Readonly<Record<string, string | null>>;

const isFlowReturn = (node: Node) => (node.data as { componentId?: string }).componentId === 'core.flow_return';

/** Each Flow Return has a handle for each output that the trigger declares. */
export const withDeclaredOutputs = (nodes: Node[], outputs: unknown): Node[] =>
  nodes.map((node) => (isFlowReturn(node) ? { ...node, data: { ...node.data, __fields: outputs } } : node));

/**
 * The edges after fields of the interface moved: they follow a new name and go with a removed
 * field. svc refuses a flow with an edge to a handle that is gone, and the canvas does not show it.
 */
export function withMovedFields(edges: Edge[], nodes: Node[], triggerId: string, inputName: string, moved: MovedFields): Edge[] {
  const next = (handle: string | null | undefined): string | null | undefined => (handle != null && Object.hasOwn(moved, handle) ? moved[handle] : undefined);
  if (inputName === '__inputs') {
    return edges.flatMap((edge) => {
      const to = edge.source === triggerId ? next(edge.sourceHandle) : undefined;
      if (to === undefined) return [edge];
      return to === null ? [] : [{ ...edge, sourceHandle: to }];
    });
  }
  const returns = new Set(nodes.filter(isFlowReturn).map((node) => node.id));
  return edges.flatMap((edge) => {
    const to = returns.has(edge.target) ? next(edge.targetHandle) : undefined;
    if (to === undefined) return [edge];
    return to === null ? [] : [{ ...edge, targetHandle: to }];
  });
}
