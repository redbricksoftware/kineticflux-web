import type { Connection, Node } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { SchemaConfigUpstreamDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

const DATA_MAPPER_COMPONENT_ID = 'core.data-mapper';
const DATA_MAPPER_SOURCE_HANDLE = 'source';

function emptyObjectTree(): SchemaTreeDTO {
  return { kind: 'object', optional: false, fields: {} };
}

/**
 * Per spec §4.2: when an edge lands on Data Mapper's `source` input and the
 * mapper has not yet been authored against another sample, flip the source
 * to `kind: 'upstream'` so the modal will fetch from the wired upstream.
 *
 * Preserves the existing source (and any cached schema) when:
 *  - the user has already authored mappings (don't destroy their work)
 *  - the source is already an upstream pointer to the same vertex+output
 *
 * Returns the next nodes array, or the original `nodes` reference when
 * nothing changed. Callers should compare by reference to decide whether
 * to dirty the canvas.
 */
export function applyUpstreamFlipOnConnect(
  nodes: ReadonlyArray<Node>,
  conn: Connection,
): ReadonlyArray<Node> {
  if (conn.targetHandle !== DATA_MAPPER_SOURCE_HANDLE) return nodes;
  if (!conn.target || !conn.source || !conn.sourceHandle) return nodes;

  const targetIdx = nodes.findIndex((n) => n.id === conn.target);
  if (targetIdx < 0) return nodes;
  const target = nodes[targetIdx];
  if (!target) return nodes;
  const data = target.data as ComponentNodeData | undefined;
  if (!data || data.componentId !== DATA_MAPPER_COMPONENT_ID) return nodes;
  const config = data.config as DataMapperConfigDTO | undefined;
  if (!config) return nodes;

  // Don't blow away authored mappings.
  if (config.mappings.length > 0) return nodes;

  // Already pointing at the same upstream — no-op.
  if (
    config.source.kind === 'upstream'
    && config.source.vertexId === conn.source
    && config.source.outputName === conn.sourceHandle
  ) {
    return nodes;
  }

  const nextSource: SchemaConfigUpstreamDTO = {
    kind: 'upstream',
    vertexId: conn.source,
    outputName: conn.sourceHandle,
    inferred: emptyObjectTree(),
    data: null,
    capturedFromRunId: null,
    capturedAt: null,
  };

  const nextConfig: DataMapperConfigDTO = { ...config, source: nextSource };
  const nextNodes = nodes.slice();
  nextNodes[targetIdx] = { ...target, data: { ...data, config: nextConfig } };
  return nextNodes;
}
