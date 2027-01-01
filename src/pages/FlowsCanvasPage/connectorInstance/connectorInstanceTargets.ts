import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { withModelSource } from '@/lib/tierBadge';
import { mayBecomeActive, wiredInputsOf } from '../canvasHelpers';

export interface ConnectorInstanceTarget {
  nodeId: string;
  label: string;
  vendor: string;
  inputName: string;
  currentInstanceId: string;
  optional?: boolean;
}

type ConnectorInstanceInput = InputDefinitionDTO & { vendor?: string };

interface NodeDataWithComponentId {
  componentId?: unknown;
  [key: string]: unknown;
}

/** The connections that a step may use in a run. */
function activeConnectorInstanceInputs(manifest: ComponentManifestDTO, nodeData: Record<string, unknown>, wired: ReadonlySet<string>): ConnectorInstanceInput[] {
  return manifest.inputs.filter(
    (input): input is ConnectorInstanceInput => input.type === InputTypeENUM.CONNECTOR_INSTANCE && mayBecomeActive(input, nodeData, manifest.inputs, wired),
  );
}

/** One target for each connection input: a step may need several, of different vendors. */
export function deriveConnectorInstanceTargets(
  nodes: ReadonlyArray<Node>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
  edges: ReadonlyArray<{ target: string; targetHandle?: string | null }> = [],
): ConnectorInstanceTarget[] {
  return nodes.flatMap((node) => {
    const data = (node.data ?? {}) as NodeDataWithComponentId;
    const manifest = typeof data.componentId === 'string' ? manifestsById.get(data.componentId) : undefined;
    if (!manifest) return [];
    return activeConnectorInstanceInputs(manifest, withModelSource(manifest.name, data), wiredInputsOf(node.id, edges)).flatMap((input) => {
      if (!input.vendor) return [];
      const current = data[input.name];
      return {
        nodeId: node.id,
        label: manifest.displayName ?? node.id,
        vendor: input.vendor,
        inputName: input.name,
        currentInstanceId: typeof current === 'string' ? current : '',
        optional: input.required === false,
      };
    });
  });
}

export interface InstanceAssignment {
  nodeId: string;
  inputName: string;
  instanceId: string;
}

/**
 * Writes each connection into the input that its step has for it. Two components may name it differently.
 * Without a connection (an empty `instanceId`) the input is removed: a run refuses an empty text as an id.
 */
export function assignInstances(nodes: Node[], assignments: ReadonlyArray<InstanceAssignment>): Node[] {
  return nodes.map((node) => {
    const own = assignments.filter((a) => a.nodeId === node.id);
    if (own.length === 0) return node;
    const data: Record<string, unknown> = { ...node.data };
    for (const { inputName, instanceId } of own) {
      if (instanceId) data[inputName] = instanceId;
      else delete data[inputName];
    }
    return { ...node, data };
  });
}

export interface ConnectorInstanceSectionData {
  vendor: string;
  vertices: Array<{ nodeId: string; label: string; currentInstanceId: string; inputName: string; optional?: boolean }>;
}

export function groupConnectorInstanceTargetsByVendor(
  targets: ReadonlyArray<ConnectorInstanceTarget>,
): ConnectorInstanceSectionData[] {
  const byVendor = new Map<string, ConnectorInstanceSectionData>();
  for (const t of targets) {
    const existing = byVendor.get(t.vendor);
    const entry = existing ?? { vendor: t.vendor, vertices: [] };
    entry.vertices.push({
      nodeId: t.nodeId,
      label: t.label,
      currentInstanceId: t.currentInstanceId,
      inputName: t.inputName,
      optional: t.optional,
    });
    if (!existing) byVendor.set(t.vendor, entry);
  }
  return Array.from(byVendor.values());
}
