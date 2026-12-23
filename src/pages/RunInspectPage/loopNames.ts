import type { FlowRunVertexResultRow } from '@/api/runs/useVertexResults';

type Nodes = readonly { id: string; data?: unknown }[];
/** The components by their id, in the language of the user. */
type Manifests = ReadonlyMap<string, { displayName: string }>;

/** What to call a step: as the canvas does. */
export function nameOfStep(nodes: Nodes, id: string, manifests: Manifests): string {
  const { label, componentId } = (nodes.find((n) => n.id === id)?.data ?? {}) as { label?: unknown; componentId?: unknown };
  const displayName = typeof componentId === 'string' ? manifests.get(componentId)?.displayName : undefined;
  return [label, displayName, componentId].find((n): n is string => typeof n === 'string' && n !== '') ?? id;
}

/** What to call the loops of a run: two with the same name also get the start of their id. */
export function loopNamesOf(nodes: Nodes, loopIds: Iterable<string>, manifests: Manifests): Map<string, string> {
  const names = [...new Set(loopIds)].map((id) => [id, nameOfStep(nodes, id, manifests)] as const);
  const isShared = (name: string) => names.filter(([, n]) => n === name).length > 1;
  return new Map(names.map(([id, name]) => [id, isShared(name) ? `${name} (${id.slice(0, 8)})` : name]));
}

export function loopIdsOf(results: readonly FlowRunVertexResultRow[]): string[] {
  return [...new Set(results.flatMap((r) => r.loopVertexId ?? []))];
}

/** The loop that a row belongs to, if its step has rows of more than one loop. */
export function loopNameOfStep(
  nodes: Nodes,
  results: readonly FlowRunVertexResultRow[],
  row: FlowRunVertexResultRow,
  manifests: Manifests,
): string | undefined {
  if (!row.loopVertexId || loopIdsOf(results.filter((r) => r.vertexId === row.vertexId)).length < 2) return undefined;
  return loopNamesOf(nodes, loopIdsOf(results), manifests).get(row.loopVertexId);
}
