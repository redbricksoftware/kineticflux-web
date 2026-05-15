import type { DragEvent } from 'react';
import type { Connection, Edge, Node, ReactFlowInstance } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { EMPTY_DATA_MAPPER_CONFIG } from './data-mapper/defaults';

/**
 * Per-input-type compatibility table for the per-input-handle-override
 * pattern (langflow-style): every non-HANDLE input also gets an optional
 * handle dot whose accepts is determined by the input's underlying type.
 *
 * STRING/MULTILINE_STRING accept JSON too — at runtime gatherInputsForVertex
 * stringifies object/array values via JSON.stringify so a Webhook.body (json)
 * wired into Agent.input (multilineString) becomes a JSON-stringified prompt.
 *
 * SECRET / SECRET_FILE / TABLE / DATA_MAPPER_CONFIG / TAB are NOT wirable —
 * either they hold credentials (SECRET), or they need editor-driven
 * structured input that doesn't make sense to receive from upstream.
 *
 * Returns null when the input type is not wirable at all (canvas should
 * not allow a connection regardless).
 */
function effectiveAcceptsForInput(inputType: InputTypeENUM): string[] | null {
  switch (inputType) {
    case InputTypeENUM.HANDLE:
      // HANDLE inputs use their own `accepts` field; caller handles that path.
      return null;
    case InputTypeENUM.STRING:
    case InputTypeENUM.MULTILINE_STRING:
      return ['string', 'json', 'number', 'boolean'];
    case InputTypeENUM.INTEGER:
      return ['number', 'string'];
    case InputTypeENUM.BOOLEAN:
      return ['boolean', 'string'];
    case InputTypeENUM.DROPDOWN:
    case InputTypeENUM.MULTISELECT:
      return ['string', 'json'];
    case InputTypeENUM.DATA:
      return ['json', 'string', 'number', 'boolean'];
    case InputTypeENUM.SECRET:
    case InputTypeENUM.SECRET_FILE:
    case InputTypeENUM.TABLE:
    case InputTypeENUM.DATA_MAPPER_CONFIG:
    case InputTypeENUM.TAB:
      return null;
    default:
      return null;
  }
}

export function buildIsValidConnection(
  nodes: ReadonlyArray<{ id: string; type?: string; data: unknown }>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
): (c: Connection | Edge) => boolean {
  return (c) => {
    const src = nodes.find((n) => n.id === c.source);
    const tgt = nodes.find((n) => n.id === c.target);
    if (!src || !tgt) return false;
    if (src.type !== COMPONENT_NODE_TYPE || tgt.type !== COMPONENT_NODE_TYPE) return true;

    const srcM = manifestsById.get((src.data as ComponentNodeData).componentId);
    const tgtM = manifestsById.get((tgt.data as ComponentNodeData).componentId);
    const sourceHandle = 'sourceHandle' in c ? (c.sourceHandle ?? null) : null;
    const targetHandle = 'targetHandle' in c ? (c.targetHandle ?? null) : null;
    const out = srcM?.outputs.find((o) => o.name === sourceHandle);
    const inp = tgtM?.inputs.find((i) => i.name === targetHandle);
    if (!out || !inp) return false;

    // Source: HANDLE outputs use their declared handleType; DATA outputs
    // default to 'json' (per the per-input-handle-override pattern — see
    // shared-dto DataOutputDTO comment).
    const sourceHandleType = out.type === 'HANDLE'
      ? out.handleType
      : (out.handleType ?? 'json');

    // Target: HANDLE inputs use their explicit `accepts`; non-HANDLE inputs
    // fall back to the per-input-type compatibility table above. Inputs that
    // declare noHandle are not wirable.
    if ('noHandle' in inp && (inp as { noHandle?: boolean }).noHandle === true) return false;
    let accepts: string[];
    if (inp.type === InputTypeENUM.HANDLE) {
      accepts = Array.isArray(inp.accepts) ? inp.accepts : [inp.accepts];
    } else {
      const fallback = effectiveAcceptsForInput(inp.type);
      if (fallback === null) return false;
      accepts = fallback;
    }
    return accepts.includes(sourceHandleType);
  };
}

interface DropDeps {
  rfInstance: Pick<ReactFlowInstance, 'screenToFlowPosition'> | null;
  setNodes: (updater: (nds: Node[]) => Node[]) => void;
  setDirty: (v: boolean) => void;
  /** Manifest map used to stamp componentVersion on drop. Optional for back-compat. */
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
}

export function buildOnDrop(deps: DropDeps): (e: DragEvent<HTMLDivElement>) => void {
  return (e) => {
    e.preventDefault();
    const componentId = e.dataTransfer.getData('application/x-ib-component');
    if (!componentId || !deps.rfInstance) return;
    const position = deps.rfInstance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const manifest = deps.manifestsById?.get(componentId);
    const newNode: Node = {
      id: crypto.randomUUID(),
      type: COMPONENT_NODE_TYPE,
      position,
      data: buildInitialNodeData(componentId, manifest?.version),
    };
    deps.setNodes((nds) => nds.concat(newNode));
    deps.setDirty(true);
  };
}

// Seed manifest-required scaffolding so a fresh node passes svc validation
// the moment the user clicks Save. Components whose manifest declares a
// non-trivial required config (e.g. Data Mapper's DATA_MAPPER_CONFIG input)
// would otherwise 422 with MISSING_REQUIRED_INPUT until the modal is opened.
// componentVersion is stamped from the live manifest on drop so the vertex is
// immediately versioned (spec §6).
function buildInitialNodeData(componentId: string, componentVersion?: number): ComponentNodeData {
  const version = componentVersion ?? 1;
  if (componentId === 'core.data-mapper') {
    return { componentId, componentVersion: version, config: EMPTY_DATA_MAPPER_CONFIG } satisfies ComponentNodeData;
  }
  return { componentId, componentVersion: version } satisfies ComponentNodeData;
}

export function onDragOver(e: DragEvent<HTMLDivElement>): void {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}
