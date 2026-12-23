/* eslint-disable react-refresh/only-export-components -- context + hook co-locate per React context pattern */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { useInUserLanguage } from './TranslatedManifestsContext';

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

type NodeLike = { id: string; data: unknown };

/** True when the nodes differ at most in place, size or selection. */
const sameData = (a: ReadonlyArray<NodeLike>, b: ReadonlyArray<NodeLike>): boolean =>
  a.length === b.length && a.every((n, i) => n.id === b[i]?.id && n.data === b[i]?.data);

interface ProviderProps {
  nodes: ReadonlyArray<NodeLike>;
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
export function IncomingByInputProvider({ nodes: currentNodes, edges, manifests: givenManifests, children }: ProviderProps) {
  const manifests = useInUserLanguage(givenManifests);
  // A drag makes a new array of nodes at every frame. Every node card reads this context, so
  // the value changes only with what is in the nodes: a card also reads the other nodes' data then.
  const [nodes, setNodes] = useState(currentNodes);
  if (nodes !== currentNodes && !sameData(nodes, currentNodes)) setNodes(currentNodes);

  const value = useMemo<IncomingByInputMap>(() => {
    // Build a nodeId → ComponentNodeData lookup once.
    const nodeById = new Map<string, unknown>();
    for (const n of nodes) nodeById.set(n.id, n.data);

    // Iterate edges once: O(E) total, not O(E) per node.
    const result = new Map<string, Map<string, IncomingEdgeInfo>>();
    for (const e of edges) {
      if (typeof e.targetHandle !== 'string') continue;
      const upstreamData = nodeById.get(e.source) as ComponentNodeData | undefined;
      const upstreamManifest = upstreamData?.componentId ? manifests?.get(upstreamData.componentId) : undefined;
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
