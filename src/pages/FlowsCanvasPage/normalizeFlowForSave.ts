/**
 * Final-pass normalizer applied to the FlowGraph just before a PATCH save.
 *
 * Today: ensures every component vertex carries `componentVersion`. Legacy
 * vertices that pre-date the versioning spec (spec §6) won't have the field
 * — default them to 1 rather than requiring every user to manually upgrade
 * before saving.
 *
 * This is intentionally a pure function so it can be unit-tested in isolation.
 */
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';

export function normalizeFlowForSave(graph: FlowGraph): FlowGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      if ((n as { type?: string }).type !== COMPONENT_NODE_TYPE) return n;
      const data = (n.data ?? {}) as Record<string, unknown>;
      if (typeof data.componentVersion === 'number') return n;
      return { ...n, data: { ...data, componentVersion: 1 } };
    }),
  };
}
