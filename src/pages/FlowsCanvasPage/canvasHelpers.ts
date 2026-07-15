import type { DragEvent } from 'react';
import type { Connection, Edge, Node, ReactFlowInstance } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/components/component-node.dto';
import { EMPTY_DATA_MAPPER_CONFIG } from './data-mapper/defaults';
import { effectiveAcceptsForInputDef, effectiveSourceTypeForOutput } from './handle-compat';
import { getLoopBodyVertexIds } from './loopHelpers';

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

/**
 * Drop edges that reference a missing node or a HANDLE that won't render, so a
 * malformed graph cannot crash <ReactFlow> on render (the editor's error
 * boundary would otherwise take down the whole page). The crash vector is an
 * assistant-streamed snapshot wiring into a NON-wirable input — e.g. a Data
 * Mapper's `config` (DATA_MAPPER_CONFIG), which renders no target Handle — so
 * xyflow can't resolve the edge's target handle element.
 *
 * Conservative on purpose: only removes an edge whose endpoint node is missing,
 * or whose source/target handle is absent or non-wirable (no rendered Handle) on
 * a KNOWN component manifest. A type-MISMATCHED edge into a valid, rendered
 * handle is KEPT — it renders fine and surfaces through normal save-time
 * validation. Lenient while a manifest hasn't loaded yet (keep) and for
 * non-component nodes such as triggers (keep).
 */
export function sanitizeGraphEdges(
  nodes: ReadonlyArray<{ id: string; type?: string; data: unknown }>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
  edges: ReadonlyArray<Edge>,
): Edge[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  return edges.filter((e) => {
    const src = nodeById.get(e.source);
    const tgt = nodeById.get(e.target);
    if (!src || !tgt) return false;
    if (tgt.type === COMPONENT_NODE_TYPE) {
      const tgtM = manifestsById.get((tgt.data as ComponentNodeData).componentId);
      if (tgtM) {
        const inp = tgtM.inputs.find((i) => i.name === (e.targetHandle ?? null));
        // Allow dynamic FlowReturn target handles (not in static manifest).
        const isDynamicFlowReturn =
          !inp &&
          (tgt.data as ComponentNodeData).componentId === 'core.flow_return' &&
          !!((tgt.data as Record<string, unknown>).__fields as Array<{ name: string }> | undefined)
            ?.some((f) => f.name === e.targetHandle);
        if (!isDynamicFlowReturn && (!inp || effectiveAcceptsForInputDef(inp) === null)) return false;
      }
    }
    if (src.type === COMPONENT_NODE_TYPE) {
      const srcM = manifestsById.get((src.data as ComponentNodeData).componentId);
      if (srcM) {
        const out = srcM.outputs.find((o) => o.name === (e.sourceHandle ?? null));
        // Allow dynamic FlowInputTrigger source handles (not in static manifest).
        const isDynamicFlowInput =
          !out &&
          (src.data as ComponentNodeData).componentId === 'generic.flow_input_trigger' &&
          !!((src.data as Record<string, unknown>).__inputs as Array<{ name: string }> | undefined)
            ?.some((f) => f.name === e.sourceHandle);
        if (!isDynamicFlowInput && (!out || effectiveSourceTypeForOutput(out) === null)) return false;
      }
    }
    return true;
  });
}

export function buildIsValidConnection(
  nodes: ReadonlyArray<{ id: string; type?: string; data: unknown }>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
  edges?: ReadonlyArray<Edge>,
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

    // FlowInputTrigger has no static manifest outputs — its source handles are
    // dynamic (derived from data.__inputs, one per declared input field, type 'json').
    const isDynamicFlowInputSource =
      !out &&
      (src.data as ComponentNodeData).componentId === 'generic.flow_input_trigger' &&
      !!((src.data as Record<string, unknown>).__inputs as Array<{ name: string }> | undefined)
        ?.some((f) => f.name === sourceHandle);

    // FlowReturn has no static manifest inputs — its target handles are dynamic
    // (derived from data.__fields, one per declared output field, accepts any data).
    const isDynamicFlowReturnTarget =
      !inp &&
      (tgt.data as ComponentNodeData).componentId === 'core.flow_return' &&
      !!((tgt.data as Record<string, unknown>).__fields as Array<{ name: string }> | undefined)
        ?.some((f) => f.name === targetHandle);

    if (!isDynamicFlowInputSource && !out) return false;
    if (!isDynamicFlowReturnTarget && !inp) return false;

    // Resolve effective type for the source handle.
    const sourceHandleType: string | null = isDynamicFlowInputSource
      ? 'json'
      : effectiveSourceTypeForOutput(out!);
    if (sourceHandleType === null) return false;

    // Resolve effective accepts for the target handle.
    const accepts: string[] | null = isDynamicFlowReturnTarget
      ? ['json', 'string', 'number', 'boolean', 'RunError']
      : effectiveAcceptsForInputDef(inp!);
    if (accepts === null) return false;
    if (!accepts.includes(sourceHandleType)) return false;

    // ── Loop routing rules ──────────────────────────────────────────────────
    // Only apply when edges are supplied (they are optional for back-compat).
    if (edges) {
      const srcComponentId = (src.data as ComponentNodeData).componentId;
      const tgtComponentId = (tgt.data as ComponentNodeData).componentId;

      // Rule 1: Cross-loop LoopEnd — a body vertex of Loop A cannot connect
      //         to Loop B's LoopEnd.
      if (tgtComponentId === 'core.loop-end') {
        const tgtData = tgt.data as Record<string, unknown>;
        const tgtLoopId = typeof tgtData.loopId === 'string' ? tgtData.loopId : null;
        if (tgtLoopId) {
          const enclosingLoopId = findEnclosingLoopId(c.source!, nodes, edges);
          if (enclosingLoopId !== null && enclosingLoopId !== tgtLoopId) {
            return false; // source is inside a different loop's body
          }
        }
      }

      // Rules 2 & 3 only apply when the source is a Loop node.
      if (srcComponentId === 'core.loop') {
        const srcData = src.data as Record<string, unknown>;
        const loopEndId = typeof srcData.endVertexId === 'string' ? srcData.endVertexId : null;

        if (loopEndId) {
          const bodyIds = getLoopBodyVertexIds(c.source!, loopEndId, nodes, edges);

          // Rule 2: Loop's `done` output can only connect to non-body vertices.
          if (sourceHandle === 'done' && bodyIds.has(c.target!)) {
            return false;
          }

          // Rule 3: Loop's `item` output can only connect to body vertices OR LoopEnd.
          if (sourceHandle === 'item' && !bodyIds.has(c.target!) && c.target !== loopEndId) {
            return false;
          }
        }
      }
    }

    return true;
  };
}

/**
 * Returns the Loop vertex ID that encloses `vertexId` (i.e., `vertexId` is a
 * body vertex of that loop), or `null` if the vertex is not inside any loop body.
 *
 * A vertex is inside a loop body when it is reachable from the Loop's outputs
 * AND can reach the Loop's paired LoopEnd (same BFS intersection as
 * `getLoopBodyVertexIds`). We check all Loop nodes in the graph.
 */
export function findEnclosingLoopId(
  vertexId: string,
  nodes: ReadonlyArray<{ id: string; data: unknown }>,
  edges: ReadonlyArray<Edge>,
): string | null {
  for (const node of nodes) {
    const data = node.data as Record<string, unknown>;
    if (data.componentId !== 'core.loop') continue;
    const endVertexId = typeof data.endVertexId === 'string' ? data.endVertexId : null;
    if (!endVertexId) continue;
    const bodyIds = getLoopBodyVertexIds(node.id, endVertexId, nodes, edges);
    if (bodyIds.has(vertexId)) return node.id;
  }
  return null;
}

interface DropDeps {
  rfInstance: Pick<ReactFlowInstance, 'screenToFlowPosition'> | null;
  setNodes: (updater: (nds: Node[]) => Node[]) => void;
  setEdges?: (updater: (eds: Edge[]) => Edge[]) => void;
  setDirty: (v: boolean) => void;
  /** Manifest map used to stamp componentVersion on drop. Optional for back-compat. */
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
}

/**
 * Inserts `componentId` as a new vertex at `position` (flow-space coordinates).
 * Position-agnostic so both the drag-and-drop drop handler (position from the
 * drop event) and the palette's keyboard/click "add" affordance (position
 * approximated near the canvas center — WEB-XUX-004) share one insertion path.
 */
export function insertComponentAtPosition(
  componentId: string,
  position: { x: number; y: number },
  deps: Pick<DropDeps, 'setNodes' | 'setEdges' | 'setDirty' | 'manifestsById'>,
): void {
  const manifest = deps.manifestsById?.get(componentId);
  const componentVersion = manifest?.version ?? 1;

  // Paired insert: Loop creates a LoopEnd node to the right and a stub edge.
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
}

export function buildOnDrop(deps: DropDeps): (e: DragEvent<HTMLDivElement>) => void {
  return (e) => {
    e.preventDefault();
    const componentId = e.dataTransfer.getData('application/x-ib-component');
    if (!componentId || !deps.rfInstance) return;
    const position = deps.rfInstance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    insertComponentAtPosition(componentId, position, deps);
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
