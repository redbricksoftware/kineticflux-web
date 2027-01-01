import type { DragEvent } from 'react';
import dagre from 'dagre';
import type { Connection, Edge, Node, ReactFlowInstance } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/components/component-node.dto';
import { withModelSource } from '@/lib/tierBadge';
import { EMPTY_DATA_MAPPER_CONFIG } from './data-mapper/defaults';
import { getBrowserTimezone } from './nodes/scheduleUtils';
import { effectiveAcceptsForInputDef, effectiveSourceTypeForOutput, wireTypeSatisfies } from './handle-compat';
import { edgeCounts, getUpstreamNodeIds, loopBodyIds } from './loopHelpers';

/**
 * What a step holds, with the default of each input that it holds nothing for.
 * The editor does not store a choice that was left at its default, and a run takes the default.
 */
export function withDefaults(inputs: readonly InputDefinitionDTO[], data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...data };
  for (const input of inputs) {
    const { value } = input as { value?: unknown };
    if (value !== undefined) out[input.name] ??= value;
  }
  return out;
}

/**
 * Whether an input applies to a step as it is set: each condition of its `activeWhen`
 * holds, or it has none. `inputs` are those of the component, for their defaults. `wired`
 * are those that an edge supplies: their default does not count. Keep it in sync with
 * svc's activeWhenMatches in src/flows/services/activeInputs.ts. What the canvas shows is
 * `mayBecomeActive`.
 */
export function isInputActive(input: InputDefinitionDTO, data: Record<string, unknown>, inputs: readonly InputDefinitionDTO[], wired?: { has(name: string): boolean }): boolean {
  const { activeWhen } = input as { activeWhen?: Record<string, string | number | boolean> };
  if (!activeWhen) return true;
  const set = withDefaults(wired ? inputs.filter((i) => !wired.has(i.name)) : inputs, data);
  return Object.entries(activeWhen).every(([k, v]) => set[k] === v);
}

/** The inputs of a step that an edge supplies. */
export const wiredInputsOf = (nodeId: string, edges: ReadonlyArray<{ target: string; targetHandle?: string | null }>): ReadonlySet<string> =>
  new Set(edges.flatMap((e) => (e.target === nodeId && e.targetHandle ? [e.targetHandle] : [])));

const conditionsOf = (input: InputDefinitionDTO | undefined) => Object.entries((input as { activeWhen?: Record<string, string | number | boolean> } | undefined)?.activeWhen ?? {});

/**
 * Whether an input can apply in a run: a choice that an edge supplies is only known then, also when the
 * step has one stored. The canvas hides the other inputs. As svc's function of this name.
 */
export function mayBecomeActive(input: InputDefinitionDTO, data: Record<string, unknown>, inputs: readonly InputDefinitionDTO[], wired: { has(name: string): boolean }): boolean {
  const set = withDefaults(inputs, data);
  return conditionsOf(input).every(([name, value]) => wired.has(name) || set[name] === value);
}

/**
 * The values that the canvas offers for a choice, or null when svc loads them and any may be right.
 * svc refuses another one with INVALID_ENUM_VALUE (effectiveDropdownAllowed in its activeInputs.ts).
 */
export function offeredValues(input: InputDefinitionDTO, data: Record<string, unknown>, inputs: readonly InputDefinitionDTO[], wired: { has(name: string): boolean }): readonly string[] | null {
  if (input.type === InputTypeENUM.TAB || input.type === InputTypeENUM.MULTISELECT) return input.options;
  if (input.type !== InputTypeENUM.DROPDOWN) return null;
  const { loadOptions, optionsByDep, dependsOn, options } = input;
  // The default of a choice that a wire supplies does not count: which one it is, a run knows.
  const set = withDefaults(inputs.filter((i) => !wired.has(i.name)), data);
  if (loadOptions && Object.entries(loadOptions.activeWhen ?? {}).every(([name, value]) => set[name] === value)) return null;
  const choice = dependsOn?.[0] === undefined ? undefined : set[dependsOn[0]];
  return typeof choice === 'string' && optionsByDep && Object.hasOwn(optionsByDep, choice) ? optionsByDep[choice]! : options;
}

/** The choices on which it depends in a run whether an input applies, up the chain of its conditions: `Provider: openai`. */
export function openConditionsOf(input: InputDefinitionDTO, inputs: readonly InputDefinitionDTO[], wired: { has(name: string): boolean }, seen: readonly string[] = [input.name]): string[] {
  const found = conditionsOf(input).flatMap(([name, value]) => {
    const choice = inputs.find((i) => i.name === name);
    if (wired.has(name)) return [`${choice?.displayName ?? name}: ${value}`];
    return choice && !seen.includes(name) ? openConditionsOf(choice, inputs, wired, [...seen, name]) : [];
  });
  return [...new Set(found)];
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

/**
 * Resolves the wire type (and display label) a source handle emits, including
 * FlowInputTrigger's dynamic per-field handles (no static manifest outputs —
 * derived from data.__inputs, one per declared input field, type 'json').
 * Returns null when the handle is unknown or not wirable. Shared by
 * buildIsValidConnection and explainRejectedConnection so validation and the
 * user-facing rejection message can never disagree.
 */
function resolveSourceHandle(
  src: { data: unknown },
  sourceHandle: string | null,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
): { type: string; label: string } | null {
  const srcM = manifestsById.get((src.data as ComponentNodeData).componentId);
  const out = srcM?.outputs.find((o) => o.name === sourceHandle);
  if (out) {
    const type = effectiveSourceTypeForOutput(out);
    return type === null ? null : { type, label: out.displayName ?? out.name };
  }
  const isDynamicFlowInputSource =
    (src.data as ComponentNodeData).componentId === 'generic.flow_input_trigger' &&
    !!((src.data as Record<string, unknown>).__inputs as Array<{ name: string }> | undefined)
      ?.some((f) => f.name === sourceHandle);
  return isDynamicFlowInputSource && sourceHandle !== null
    ? { type: 'json', label: sourceHandle }
    : null;
}

/**
 * Resolves the accepts list (and display label) for a target handle, including
 * FlowReturn's dynamic per-field handles (no static manifest inputs — derived
 * from data.__fields, one per declared output field, accepts any data).
 * Returns null when the handle is unknown or not wirable.
 */
function resolveTargetHandle(
  tgt: { id: string; data: unknown },
  targetHandle: string | null,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
  edges: ReadonlyArray<Edge>,
): { accepts: string[]; label: string } | null {
  const tgtM = manifestsById.get((tgt.data as ComponentNodeData).componentId);
  const inp = tgtM?.inputs.find((i) => i.name === targetHandle);
  if (tgtM && inp) {
    // An input hidden by an unmet activeWhen renders no target handle
    // (ComponentNode omits it from wirableInputs), so it must not be a valid
    // wire target either — keep connection validity in sync with the rendered
    // handle so a connection can never target an input the user can't see.
    if (!mayBecomeActive(inp, withModelSource(tgtM.name, tgt.data as Record<string, unknown>), tgtM.inputs, wiredInputsOf(tgt.id, edges))) return null;
    const accepts = effectiveAcceptsForInputDef(inp);
    return accepts === null ? null : { accepts, label: inp.displayName ?? inp.name };
  }
  const isDynamicFlowReturnTarget =
    (tgt.data as ComponentNodeData).componentId === 'core.flow_return' &&
    !!((tgt.data as Record<string, unknown>).__fields as Array<{ name: string }> | undefined)
      ?.some((f) => f.name === targetHandle);
  return isDynamicFlowReturnTarget && targetHandle !== null
    ? { accepts: ['json', 'string', 'number', 'boolean', 'RunError'], label: targetHandle }
    : null;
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

    const sourceHandle = 'sourceHandle' in c ? (c.sourceHandle ?? null) : null;
    const targetHandle = 'targetHandle' in c ? (c.targetHandle ?? null) : null;

    const source = resolveSourceHandle(src, sourceHandle, manifestsById);
    if (source === null) return false;
    const target = resolveTargetHandle(tgt, targetHandle, manifestsById, edges ?? []);
    if (target === null) return false;
    if (!wireTypeSatisfies(source.type, target.accepts)) return false;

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
      if (srcComponentId === 'core.loop' && (sourceHandle === 'done' || sourceHandle === 'item')) {
        const loopId = src.id;
        const { endVertexId } = src.data as { endVertexId?: unknown };
        // What the graph would be: the edge being drawn is what makes a step part of the body.
        const drawn = { source: loopId, sourceHandle, target: tgt.id, targetHandle };
        const inBody = loopBodyIds(nodes, [...edges, drawn]).get(loopId)?.has(tgt.id);

        // Rule 2: Loop's `done` output can only connect to vertices that run outside its
        // body. A step may run in both, for one input fed from either (`loopScopes`).
        if (sourceHandle === 'done' && !edgeCounts(drawn, nodes, edges)) return false;

        // Rule 3: Loop's `item` output can only connect to LoopEnd or to a vertex that
        // becomes part of the body: none that comes after the loop, leads to it, or
        // belongs to another loop, unless that loop is around this one.
        if (sourceHandle === 'item' && inBody !== undefined && tgt.id !== endVertexId) {
          if (!inBody || getUpstreamNodeIds(loopId, edges).includes(tgt.id)) return false;
          const owner = findEnclosingLoopId(tgt.id, nodes, edges);
          if (owner !== null && owner !== loopId && !loopBodyIds(nodes, edges).get(owner)!.has(loopId)) return false;
        }
      }
    }

    return true;
  };
}

/** Structured reason a dragged connection was refused, for user-facing feedback. */
export type ConnectionRejection =
  /** Both ends are outputs (or both inputs) — user dragged source→source / target→target. */
  | { kind: 'same-side' }
  /** Both handles are wirable but the source wire type is not in the target's accepts. */
  | { kind: 'type-mismatch'; sourceLabel: string; sourceType: string; targetLabel: string; accepts: string[] }
  /** Anything else (loop-routing rules, unknown handle, manifest not loaded). */
  | { kind: 'generic' };

/**
 * Explains why a connection attempt was rejected, for the onConnectEnd toast
 * (W6 — rejection used to be completely silent). Uses the SAME handle
 * resolvers as buildIsValidConnection, so the message always reflects the
 * actual rule that refused the wire; anything it can't attribute to a type
 * mismatch stays 'generic' rather than guessing.
 */
export function explainRejectedConnection(
  fromHandle: { nodeId: string; id?: string | null; type: 'source' | 'target' },
  toHandle: { nodeId: string; id?: string | null; type: 'source' | 'target' },
  nodes: ReadonlyArray<{ id: string; type?: string; data: unknown }>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
  edges: ReadonlyArray<Edge> = [],
): ConnectionRejection {
  if (fromHandle.type === toHandle.type) return { kind: 'same-side' };
  const [srcH, tgtH] = fromHandle.type === 'source' ? [fromHandle, toHandle] : [toHandle, fromHandle];
  const src = nodes.find((n) => n.id === srcH.nodeId);
  const tgt = nodes.find((n) => n.id === tgtH.nodeId);
  if (!src || !tgt || src.type !== COMPONENT_NODE_TYPE || tgt.type !== COMPONENT_NODE_TYPE) {
    return { kind: 'generic' };
  }
  const source = resolveSourceHandle(src, srcH.id ?? null, manifestsById);
  const target = resolveTargetHandle(tgt, tgtH.id ?? null, manifestsById, edges);
  if (source && target && !wireTypeSatisfies(source.type, target.accepts)) {
    return {
      kind: 'type-mismatch',
      sourceLabel: source.label,
      sourceType: source.type,
      targetLabel: target.label,
      accepts: target.accepts,
    };
  }
  return { kind: 'generic' };
}

const SAME_SIDE_DROP_RADIUS_PX = 24;

/**
 * Checks whether a connection drag ended on or near another handle of the same
 * direction (`source`→`source` or `target`→`target`). xyflow's closest-handle
 * lookup ignores same-side handles, so `onConnectEnd` receives `toHandle: null`
 * unless the pointer lands directly on a handle element.
 */
export function findDroppedSameSideHandle(
  event: MouseEvent | TouchEvent,
  fromHandle: { nodeId: string; id?: string | null; type: 'source' | 'target' },
): boolean {
  const point = 'changedTouches' in event ? event.changedTouches[0] : event;
  if (!point || !Number.isFinite(point.clientX) || !Number.isFinite(point.clientY)) return false;
  const { clientX, clientY } = point;

  const isSameSideOther = (el: Element): boolean => {
    if (!el.classList.contains('react-flow__handle')) return false;
    const nodeId = el.getAttribute('data-nodeid');
    const handleId = el.getAttribute('data-handleid') ?? null;
    if (nodeId === fromHandle.nodeId && handleId === (fromHandle.id ?? null)) return false;
    const side = el.classList.contains('source') ? 'source' : el.classList.contains('target') ? 'target' : null;
    return side === fromHandle.type;
  };

  const underPointer = typeof document.elementsFromPoint === 'function'
    ? document.elementsFromPoint(clientX, clientY)
    : [];
  if (underPointer.some(isSameSideOther)) return true;

  const handles = document.querySelectorAll('.react-flow__handle');
  for (const el of handles) {
    if (!isSameSideOther(el)) continue;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    if (Math.hypot(clientX - cx, clientY - cy) <= SAME_SIDE_DROP_RADIUS_PX) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the Loop vertex ID whose body `vertexId` is in, the innermost one if loops
 * are nested, or `null` if the vertex is not inside any loop body.
 */
export function findEnclosingLoopId(
  vertexId: string,
  nodes: ReadonlyArray<{ id: string; data: unknown }>,
  edges: ReadonlyArray<Edge>,
): string | null {
  const around = [...loopBodyIds(nodes, edges)].filter(([, body]) => body.has(vertexId));
  // The body of an outer loop contains that of the inner one, and its Loop.
  return around.sort(([, a], [, b]) => a.size - b.size)[0]?.[0] ?? null;
}

interface DropDeps {
  rfInstance: Pick<ReactFlowInstance, 'screenToFlowPosition'> | null;
  setNodes: (updater: (nds: Node[]) => Node[]) => void;
  setEdges?: (updater: (eds: Edge[]) => Edge[]) => void;
  setDirty: (v: boolean) => void;
  /** Manifest map used to stamp componentVersion on drop. Optional for back-compat. */
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
  /** Called right before inserting a valid dropped component (e.g. to record undo history). */
  onBeforeInsert?: () => void;
}

export const DEFAULT_NODE_WIDTH = 280;
export const DEFAULT_NODE_HEIGHT = 360;
export const NODE_GAP_X = 60;
export const NODE_GAP_Y = 48;

interface SizedNode {
  position: { x: number; y: number };
  measured?: { width?: number; height?: number };
  width?: number;
  height?: number;
}

function nodeDimensions(n: Pick<SizedNode, 'measured' | 'width' | 'height'>): { width: number; height: number } {
  return {
    width: n.measured?.width ?? n.width ?? DEFAULT_NODE_WIDTH,
    height: n.measured?.height ?? n.height ?? DEFAULT_NODE_HEIGHT,
  };
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return !(
    ax + aw + NODE_GAP_X <= bx ||
    bx + bw + NODE_GAP_X <= ax ||
    ay + ah + NODE_GAP_Y <= by ||
    by + bh + NODE_GAP_Y <= ay
  );
}

/**
 * Finds the nearest grid slot starting at `basePosition` that does not overlap
 * any existing node, using measured dimensions (with safe defaults for unmeasured
 * nodes) so tall cards push subsequent rows cleanly below them.
 */
export function findNonOverlappingPosition(
  basePosition: { x: number; y: number },
  existingNodes: ReadonlyArray<SizedNode>,
  newNodeSize?: { width?: number; height?: number },
): { x: number; y: number } {
  const candW = newNodeSize?.width ?? DEFAULT_NODE_WIDTH;
  const candH = newNodeSize?.height ?? DEFAULT_NODE_HEIGHT;
  const colStep = Math.max(candW, DEFAULT_NODE_WIDTH) + NODE_GAP_X;
  const maxCols = 4;

  let rowY = basePosition.y;
  for (let row = 0; row < Math.max(8, existingNodes.length + 2); row += 1) {
    let nextRowY = rowY + candH + NODE_GAP_Y;
    for (let col = 0; col < maxCols; col += 1) {
      const candidate = { x: basePosition.x + col * colStep, y: rowY };
      const blockers = existingNodes.filter((n) => {
        const dim = nodeDimensions(n);
        return rectsOverlap(candidate.x, candidate.y, candW, candH, n.position.x, n.position.y, dim.width, dim.height);
      });
      if (blockers.length === 0) return candidate;
      for (const b of blockers) {
        const bBottom = b.position.y + nodeDimensions(b).height + NODE_GAP_Y;
        if (bBottom > nextRowY) nextRowY = bBottom;
      }
    }
    rowY = nextRowY;
  }

  return { x: basePosition.x, y: rowY };
}

/**
 * Computes a left-to-right dagre layout using each node's measured dimensions
 * (falling back to default card dimensions). Called only when the user clicks
 * Tidy up.
 */
export function layoutCanvasNodes(nodes: Node[], edges: Edge[]): Node[] {
  if (nodes.length === 0) return nodes;
  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 100, marginx: 24, marginy: 24 });
  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const n of nodes) {
    const { width, height } = nodeDimensions(n);
    g.setNode(n.id, { width, height });
  }
  for (const e of edges) {
    if (nodeIds.has(e.source) && nodeIds.has(e.target)) {
      g.setEdge(e.source, e.target);
    }
  }
  dagre.layout(g);
  return nodes.map((n) => {
    const pos = g.node(n.id);
    const { width, height } = nodeDimensions(n);
    return {
      ...n,
      position: {
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
      },
    };
  });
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
    deps.onBeforeInsert?.();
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
  if (componentId === 'generic.schedule_trigger') {
    return { componentId, componentVersion: version, timezone: getBrowserTimezone() } satisfies ComponentNodeData;
  }
  return { componentId, componentVersion: version } satisfies ComponentNodeData;
}

export function onDragOver(e: DragEvent<HTMLDivElement>): void {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}
