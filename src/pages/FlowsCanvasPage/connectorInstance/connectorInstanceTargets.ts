import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

export interface ConnectorInstanceTarget {
  nodeId: string;
  label: string;
  vendor: string;
  inputName: string;
  currentInstanceId: string;
}

type ConnectorInstanceInput = InputDefinitionDTO & { vendor?: string };

interface NodeDataWithComponentId {
  componentId?: unknown;
  [key: string]: unknown;
}

function getConnectorInstanceInput(
  manifest: ComponentManifestDTO | undefined,
  nodeData?: Record<string, unknown>,
): ConnectorInstanceInput | undefined {
  if (!manifest) return undefined;
  const ciInputs = manifest.inputs.filter(
    (input): input is ConnectorInstanceInput => input.type === InputTypeENUM.CONNECTOR_INSTANCE,
  );
  if (ciInputs.length === 0) return undefined;
  if (ciInputs.length === 1 || !nodeData) return ciInputs[0];

  const active = ciInputs.find((input) => {
    const aw = input.activeWhen;
    if (!aw || typeof aw !== 'object') return true;
    return Object.entries(aw).every(([key, val]) => nodeData[key] === val);
  });
  return active ?? ciInputs[0];
}

export function deriveConnectorInstanceTargets(
  nodes: ReadonlyArray<Node>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
): ConnectorInstanceTarget[] {
  const targets: ConnectorInstanceTarget[] = [];
  for (const node of nodes) {
    const data = (node.data ?? {}) as NodeDataWithComponentId;
    const componentId = typeof data.componentId === 'string' ? data.componentId : '';
    const manifest = manifestsById.get(componentId);
    const input = getConnectorInstanceInput(manifest, data as Record<string, unknown>);
    if (!input || !manifest || !input.vendor) continue;
    const currentInstanceId =
      typeof data[input.name] === 'string' ? (data[input.name] as string) : '';
    targets.push({
      nodeId: node.id,
      label: manifest.displayName ?? node.id,
      vendor: input.vendor,
      inputName: input.name,
      currentInstanceId,
    });
  }
  return targets;
}

export interface ConnectorInstanceSectionData {
  vendor: string;
  vertices: Array<{ nodeId: string; label: string; currentInstanceId: string; inputName: string }>;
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
    });
    if (!existing) byVendor.set(t.vendor, entry);
  }
  return Array.from(byVendor.values());
}
