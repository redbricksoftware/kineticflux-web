import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

type FlowNode = FlowGraph['nodes'][number];
type FlowEdge = FlowGraph['edges'][number];

export interface FlowGraphDiff {
  nodesAdded: { id: string; label: string }[];
  nodesRemoved: { id: string; label: string }[];
  nodesChanged: { id: string; label: string; fieldChanges: { field: string; old: unknown; new: unknown }[] }[];
  edgesAdded: { id: string; sourceLabel: string; targetLabel: string }[];
  edgesRemoved: { id: string; sourceLabel: string; targetLabel: string }[];
}

function nodeLabel(n: FlowNode | undefined): string {
  const data = (n as { data?: { label?: unknown; componentId?: unknown } } | undefined)?.data;
  if (typeof data?.label === 'string' && data.label) return data.label;
  if (typeof data?.componentId === 'string' && data.componentId) return data.componentId;
  return (n as { id?: string } | undefined)?.id ?? '?';
}

function nodeConfig(n: FlowNode): Record<string, unknown> {
  const cfg = (n as { data?: { config?: unknown } }).data?.config;
  return cfg && typeof cfg === 'object' ? (cfg as Record<string, unknown>) : {};
}

function indexById<T extends { id?: unknown }>(arr: readonly T[] | undefined): Map<string, T> {
  const m = new Map<string, T>();
  for (const item of arr ?? []) m.set(String((item as { id?: unknown }).id ?? ''), item);
  return m;
}

/** Structured diff of two flow graphs (pre -> post). Node/edge identity is by `id`. */
export function diffFlowGraphs(pre: FlowGraph, post: FlowGraph): FlowGraphDiff {
  const preNodes = indexById<FlowNode>(pre?.nodes);
  const postNodes = indexById<FlowNode>(post?.nodes);
  const preEdges = indexById<FlowEdge>(pre?.edges);
  const postEdges = indexById<FlowEdge>(post?.edges);

  const nodesAdded: FlowGraphDiff['nodesAdded'] = [];
  const nodesChanged: FlowGraphDiff['nodesChanged'] = [];
  for (const [id, n] of postNodes) {
    const before = preNodes.get(id);
    if (!before) { nodesAdded.push({ id, label: nodeLabel(n) }); continue; }
    const beforeCfg = nodeConfig(before);
    const afterCfg = nodeConfig(n);
    const fields = new Set([...Object.keys(beforeCfg), ...Object.keys(afterCfg)]);
    const fieldChanges: { field: string; old: unknown; new: unknown }[] = [];
    for (const f of fields) {
      if (JSON.stringify(beforeCfg[f]) !== JSON.stringify(afterCfg[f])) {
        fieldChanges.push({ field: f, old: beforeCfg[f], new: afterCfg[f] });
      }
    }
    if (fieldChanges.length > 0) nodesChanged.push({ id, label: nodeLabel(n), fieldChanges });
  }
  const nodesRemoved: FlowGraphDiff['nodesRemoved'] = [];
  for (const [id, n] of preNodes) if (!postNodes.has(id)) nodesRemoved.push({ id, label: nodeLabel(n) });

  const edgeRow = (e: FlowEdge, nodes: Map<string, FlowNode>) => {
    const src = (e as { source?: string }).source ?? '';
    const tgt = (e as { target?: string }).target ?? '';
    return { id: String((e as { id?: unknown }).id ?? ''), sourceLabel: nodeLabel(nodes.get(src)), targetLabel: nodeLabel(nodes.get(tgt)) };
  };
  const edgesAdded: FlowGraphDiff['edgesAdded'] = [];
  for (const [id, e] of postEdges) if (!preEdges.has(id)) edgesAdded.push(edgeRow(e, postNodes));
  const edgesRemoved: FlowGraphDiff['edgesRemoved'] = [];
  for (const [id, e] of preEdges) if (!postEdges.has(id)) edgesRemoved.push(edgeRow(e, preNodes));

  return { nodesAdded, nodesRemoved, nodesChanged, edgesAdded, edgesRemoved };
}
