import type { Edge, Node } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { SchemaConfigUpstreamDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
// R3 finding #20: use shared emptyObjectTree instead of a local copy
import { emptyObjectTree } from './dmUtils';

const DATA_MAPPER_COMPONENT_ID = 'core.data-mapper';
const DATA_MAPPER_SOURCE_HANDLE = 'source';

/** Whether the source is a sample or a schema that the user gave. */
function hasOwnSource({ source }: DataMapperConfigDTO): boolean {
  if (source.kind === 'upstream') return false;
  const { inferred } = source;
  return (source.kind === 'sample' && source.data != null) || inferred.kind !== 'object' || Object.keys(inferred.fields).length > 0;
}

/**
 * Migration counterpart to `applyUpstreamFlipOnConnect`: scans an already-loaded
 * graph and flips any DataMapper whose `source` input is wired but whose stored
 * `source.kind` is still `sample`/`swagger`/`manual`. Never overwrites a
 * DataMapper that has authored mappings, nor a sample or a schema that the user
 * gave it: that is a choice against the wired step, made after the wiring.
 *
 * Needed because flows authored before the upstream-source feature shipped
 * (or page-loads in general — `onConnect` only fires on user-initiated wires)
 * never trip the auto-flip otherwise.
 *
 * Returns the original `nodes` reference when nothing changed so callers can
 * skip dirtying the canvas via a reference compare.
 */
export function applyUpstreamFlipOnLoad(
  nodes: ReadonlyArray<Node>,
  edges: ReadonlyArray<Edge>,
): ReadonlyArray<Node> {
  let next: Node[] | null = null;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    const data = node.data as ComponentNodeData | undefined;
    if (!data || data.componentId !== DATA_MAPPER_COMPONENT_ID) continue;
    const config = data.config as DataMapperConfigDTO | undefined;
    if (!config) continue;

    // Find the edge currently wired to this DataMapper's `source` input.
    const edge = edges.find(
      (e) => e.target === node.id && e.targetHandle === DATA_MAPPER_SOURCE_HANDLE,
    );
    if (!edge || !edge.source || !edge.sourceHandle) continue;

    // Don't overwrite authored work.
    if (config.mappings.length > 0 || hasOwnSource(config)) continue;

    // Already pointing at the same upstream.
    if (
      config.source.kind === 'upstream'
      && config.source.vertexId === edge.source
      && config.source.outputName === edge.sourceHandle
    ) {
      continue;
    }

    const nextSource: SchemaConfigUpstreamDTO = {
      kind: 'upstream',
      vertexId: edge.source,
      outputName: edge.sourceHandle,
      inferred: emptyObjectTree(),
      data: null,
      capturedFromRunId: null,
      capturedAt: null,
    };
    const nextConfig: DataMapperConfigDTO = { ...config, source: nextSource };
    next ??= nodes.slice();
    next[i] = { ...node, data: { ...data, config: nextConfig } };
  }
  return next ?? nodes;
}
