import type { DragEvent } from 'react';
import type { Connection, Edge, Node, ReactFlowInstance } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { EMPTY_DATA_MAPPER_CONFIG } from './data-mapper/defaults';
import { effectiveAcceptsForInputDef, effectiveSourceTypeForOutput } from './handle-compat';

/**
 * Evaluates an input-level `activeWhen` predicate against the node's data
 * snapshot. Returns true when no gate is declared OR when every (k,v) pair
 * matches `data[k] === v`. The canvas hides inactive input rows (both the
 * config tab via NodeInputForm and the Advanced panel) — keep this in sync
 * with svc/src/flows/services/flowGraph.validator.ts:activeWhenMatches so
 * canvas visibility and svc validation agree on the active set.
 */
export function isInputActive(input: InputDefinitionDTO, data: Record<string, unknown>): boolean {
  const activeWhen = (input as { activeWhen?: Record<string, string | number | boolean> }).activeWhen;
  if (!activeWhen) return true;
  return Object.entries(activeWhen).every(([k, v]) => data[k] === v);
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

    const sourceHandleType = effectiveSourceTypeForOutput(out);
    if (sourceHandleType === null) return false;
    const accepts = effectiveAcceptsForInputDef(inp);
    if (accepts === null) return false;
    return accepts.includes(sourceHandleType);
  };
}

interface DropDeps {
  rfInstance: Pick<ReactFlowInstance, 'screenToFlowPosition'> | null;
  setNodes: (updater: (nds: Node[]) => Node[]) => void;
  setEdges?: (updater: (eds: Edge[]) => Edge[]) => void;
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
    const componentVersion = manifest?.version ?? 1;

    // Paired drop: Loop creates a LoopEnd node to the right and a stub edge.
    if (componentId === 'core.loop') {
      const loopId = crypto.randomUUID();
      const loopEndId = crypto.randomUUID();
      const loopEndManifest = deps.manifestsById?.get('core.loop-end');
      const loopEndVersion = loopEndManifest?.version ?? 1;

      const loopNode: Node = {
        id: loopId,
        type: COMPONENT_NODE_TYPE,
        position,
        data: {
          componentId: 'core.loop',
          componentVersion,
          endVertexId: loopEndId,
        } satisfies ComponentNodeData,
      };
      const loopEndNode: Node = {
        id: loopEndId,
        type: COMPONENT_NODE_TYPE,
        position: { x: position.x + 250, y: position.y },
        data: {
          componentId: 'core.loop-end',
          componentVersion: loopEndVersion,
          loopId,
        } satisfies ComponentNodeData,
      };

      deps.setNodes((nds) => nds.concat(loopNode, loopEndNode));

      if (deps.setEdges) {
        const stubEdge: Edge = {
          id: crypto.randomUUID(),
          source: loopId,
          sourceHandle: 'item',
          target: loopEndId,
          targetHandle: 'bodyResult',
          type: 'default',
        };
        deps.setEdges((eds) => eds.concat(stubEdge));
      }

      deps.setDirty(true);
      return;
    }

    const newNode: Node = {
      id: crypto.randomUUID(),
      type: COMPONENT_NODE_TYPE,
      position,
      data: buildInitialNodeData(componentId, componentVersion),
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
