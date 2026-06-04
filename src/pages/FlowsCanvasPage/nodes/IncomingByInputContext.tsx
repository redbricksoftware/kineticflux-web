/* eslint-disable react-refresh/only-export-components -- context + hook co-locate per React context pattern */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';

export interface IncomingEdgeInfo {
  upstreamLabel: string;
  sourceHandle: string;
  upstreamNodeId: string;
}

/** Map of nodeId → (inputName → IncomingEdgeInfo). Computed once in FlowsCanvasPage
 *  and consumed per-node via useIncomingByInput(nodeId), avoiding O(E×N) per-node
 *  per-render iteration. */
export type IncomingByInputMap = ReadonlyMap<string, ReadonlyMap<string, IncomingEdgeInfo>>;

const IncomingByInputContext = createContext<IncomingByInputMap>(new Map());

interface ProviderProps {
  nodes: ReadonlyArray<{ id: string; data: unknown }>;
  edges: ReadonlyArray<{ source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }>;
  manifests: ReadonlyMap<string, ComponentManifestDTO>;
  children: ReactNode;
}

/**
 * Computes the incomingByInput map once for the whole canvas (O(E) per graph
 * change), then provides per-node slices via useIncomingByInput(nodeId).
 *
 * This replaces the O(E×N) per-node per-render computation that previously lived
 * inside ComponentNode's useMemo (finding WC-7).
 */
export function IncomingByInputProvider({ nodes, edges, manifests, children }: ProviderProps) {
  const value = useMemo<IncomingByInputMap>(() => {
    // Build a nodeId → ComponentNodeData lookup once.
    const nodeById = new Map<string, unknown>();
    for (const n of nodes) nodeById.set(n.id, n.data);

    // Iterate edges once: O(E) total, not O(E) per node.
    const result = new Map<string, Map<string, IncomingEdgeInfo>>();
    for (const e of edges) {
      if (typeof e.targetHandle !== 'string') continue;
      const upstreamData = nodeById.get(e.source) as ComponentNodeData | undefined;
      const upstreamManifest = upstreamData?.componentId ? manifests.get(upstreamData.componentId) : undefined;
      const label = upstreamManifest?.displayName ?? upstreamData?.componentId ?? e.source;
      const info: IncomingEdgeInfo = {
        upstreamLabel: label,
        sourceHandle: typeof e.sourceHandle === 'string' ? e.sourceHandle : '',
        upstreamNodeId: e.source,
      };
      let nodeMap = result.get(e.target);
      if (!nodeMap) {
        nodeMap = new Map();
        result.set(e.target, nodeMap);
      }
      nodeMap.set(e.targetHandle, info);
    }
    return result;
  }, [nodes, edges, manifests]);

  return (
    <IncomingByInputContext.Provider value={value}>
      {children}
    </IncomingByInputContext.Provider>
  );
}

/**
 * Returns the incoming edge info map for a specific node (by nodeId).
 * Returns an empty map when the node has no incoming edges.
 */
export function useIncomingByInput(nodeId: string): ReadonlyMap<string, IncomingEdgeInfo> {
  const map = useContext(IncomingByInputContext);
  return map.get(nodeId) ?? (emptyMap as ReadonlyMap<string, IncomingEdgeInfo>);
}

const emptyMap = new Map<string, IncomingEdgeInfo>();
