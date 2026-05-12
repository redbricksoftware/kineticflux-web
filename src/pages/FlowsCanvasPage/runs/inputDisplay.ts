// SECRET-REDACTION INVARIANT: this helper reads the AUTHORED snapshot
// (`node.data` from FlowRun.flowSnapshot). It MUST NOT be called with
// resolved runtime inputs or `result.outputs` — by the time the executor
// runs, SECRET fields hold plaintext. Keep this helper restricted to
// snapshot data so resolved secrets cannot leak through this path.
import type { Edge } from '@xyflow/react';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

const TRUNCATE_AT = 200;

export type InputRow =
  | { kind: 'value'; name: string; label: string; display: string; truncated?: boolean }
  | { kind: 'secret-ref'; name: string; label: string; refId: string }
  | { kind: 'upstream'; name: string; label: string; sourceVertexId: string; sourcePort: string };

export function buildInputRows(
  manifest: ComponentManifestDTO,
  nodeData: Record<string, unknown>,
  edges: ReadonlyArray<Edge>,
  thisVertexId: string,
): InputRow[] {
  const incomingByTargetHandle = new Map<string, Edge>();
  for (const e of edges) {
    if (e.target === thisVertexId && e.targetHandle) {
      incomingByTargetHandle.set(e.targetHandle, e);
    }
  }

  const rows: InputRow[] = [];
  for (const input of manifest.inputs) {
    const row = rowForInput(input, nodeData, incomingByTargetHandle);
    if (row) rows.push(row);
  }
  return rows;
}

function rowForInput(
  input: InputDefinitionDTO,
  nodeData: Record<string, unknown>,
  incoming: Map<string, Edge>,
): InputRow | null {
  const name = input.name;
  const label = ('displayName' in input && input.displayName) ? input.displayName : name;

  if (input.type === InputTypeENUM.SECRET || input.type === InputTypeENUM.SECRET_FILE) {
    const v = nodeData[name];
    if (typeof v !== 'string' || v.length === 0) return null;
    return { kind: 'secret-ref', name, label, refId: v };
  }

  // Per-input handle override (shipped 2026-05-08): any non-SECRET input can be
  // edge-wired. The edge wins over an authored literal at runtime, so render the
  // upstream badge whenever an edge targets this input — for HANDLE inputs and
  // for data inputs alike.
  const edge = incoming.get(name);
  if (edge) {
    return {
      kind: 'upstream',
      name,
      label,
      sourceVertexId: edge.source,
      sourcePort: edge.sourceHandle ?? '',
    };
  }

  if (input.type === InputTypeENUM.HANDLE) return null;

  const v = nodeData[name];
  if (v === undefined || v === null || v === '') return null;
  const raw = typeof v === 'string' ? v : JSON.stringify(v);
  if (raw.length > TRUNCATE_AT) {
    return { kind: 'value', name, label, display: raw.slice(0, TRUNCATE_AT) + '…', truncated: true };
  }
  return { kind: 'value', name, label, display: raw };
}
