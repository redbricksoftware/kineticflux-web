import { describe, it, expect, vi } from 'vitest';
import type React from 'react';
import type { Edge, Node } from '@xyflow/react';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/components/component-node.dto';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import {
  buildIsValidConnection,
  buildOnDrop,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  explainRejectedConnection,
  findDroppedSameSideHandle,
  findNonOverlappingPosition,
  insertComponentAtPosition,
  isInputActive,
  findEnclosingLoopId,
  layoutCanvasNodes,
  mayBecomeActive,
  NODE_GAP_X,
  NODE_GAP_Y,
  openConditionsOf,
  sanitizeGraphEdges,
} from './canvasHelpers';
import { getBrowserTimezone } from './nodes/scheduleUtils';

const PRODUCER: ComponentManifestDTO = {
  componentId: 'p', vendor: 'v', name: 'p', displayName: 'P', description: '', icon: '',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
 changelog: [],
  inputs: [],
  outputs: [{ type: 'HANDLE', name: 'out', displayName: 'Out', handleType: 'X' }],
};
const CONSUMER: ComponentManifestDTO = {
  componentId: 'c', vendor: 'v', name: 'c', displayName: 'C', description: '', icon: '',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
 changelog: [],
  inputs: [{ type: InputTypeENUM.HANDLE, name: 'inp', displayName: 'In', accepts: 'X' }],
  outputs: [],
};
const STRING_CONSUMER: ComponentManifestDTO = {
  ...CONSUMER, componentId: 'cs',
  inputs: [{ type: InputTypeENUM.STRING, name: 'inp', displayName: 'In' }],
};
// A Data Mapper-like component: a wirable `source` HANDLE + a non-wirable
// `config` (DATA_MAPPER_CONFIG renders no Handle).
const CONFIG_CONSUMER: ComponentManifestDTO = {
  ...CONSUMER, componentId: 'dm',
  inputs: [
    { type: InputTypeENUM.HANDLE, name: 'source', displayName: 'Source', accepts: 'json' },
    { type: InputTypeENUM.DATA_MAPPER_CONFIG, name: 'config', displayName: 'Config' },
  ],
};
// Roulette F1 — a consumer whose wirable `gated` HANDLE input is active only
// when data.mode === 'ADVANCED'. When inactive ComponentNode renders no handle
// for it, so buildIsValidConnection must also refuse a wire into it (the two
// must stay in sync). The `ng_off`/`ng_on` nodes exercise both gate states.
const GATED_CONSUMER: ComponentManifestDTO = {
  ...CONSUMER, componentId: 'g',
  inputs: [
    { type: InputTypeENUM.HANDLE, name: 'gated', displayName: 'Gated', accepts: 'X', activeWhen: { mode: 'ADVANCED' } },
  ],
};
const manifestsById = new Map<string, ComponentManifestDTO>([
  ['p', PRODUCER], ['c', CONSUMER], ['cs', STRING_CONSUMER], ['dm', CONFIG_CONSUMER], ['g', GATED_CONSUMER],
]);

const nodes = [
  { id: 'np', type: COMPONENT_NODE_TYPE, data: { componentId: 'p' } },
  { id: 'nc', type: COMPONENT_NODE_TYPE, data: { componentId: 'c' } },
  { id: 'ns', type: COMPONENT_NODE_TYPE, data: { componentId: 'cs' } },
  { id: 'ndm', type: COMPONENT_NODE_TYPE, data: { componentId: 'dm' } },
  { id: 'ng_off', type: COMPONENT_NODE_TYPE, data: { componentId: 'g' } },
  { id: 'ng_on', type: COMPONENT_NODE_TYPE, data: { componentId: 'g', mode: 'ADVANCED' } },
  { id: 'nl', type: 'httpRequest', data: { method: 'GET' } },
];

describe('buildIsValidConnection', () => {
  const ok = buildIsValidConnection(nodes, manifestsById);

  it('accepts compatible component-to-component edge', () => {
    expect(ok({ source: 'np', target: 'nc', sourceHandle: 'out', targetHandle: 'inp' })).toBe(true);
  });

  it('rejects incompatible handle types', () => {
    expect(ok({ source: 'np', target: 'ns', sourceHandle: 'out', targetHandle: 'inp' })).toBe(false);
  });

  it('rejects unknown source handle', () => {
    expect(ok({ source: 'np', target: 'nc', sourceHandle: 'nope', targetHandle: 'inp' })).toBe(false);
  });

  it('rejects unknown target handle', () => {
    expect(ok({ source: 'np', target: 'nc', sourceHandle: 'out', targetHandle: 'nope' })).toBe(false);
  });

  it('returns true (defers to server) when either side is legacy', () => {
    expect(ok({ source: 'np', target: 'nl', sourceHandle: 'out', targetHandle: null })).toBe(true);
  });

  it('rejects a connection into an activeWhen-inactive input — roulette F1', () => {
    // `gated` is inactive on ng_off (data.mode !== 'ADVANCED'); its handle is
    // not rendered, so the wire must be refused.
    expect(ok({ source: 'np', target: 'ng_off', sourceHandle: 'out', targetHandle: 'gated' })).toBe(false);
  });

  it('accepts the connection once the gate is satisfied (input reactivated) — roulette F1', () => {
    // ng_on has data.mode === 'ADVANCED', so `gated` is active and wirable.
    expect(ok({ source: 'np', target: 'ng_on', sourceHandle: 'out', targetHandle: 'gated' })).toBe(true);
  });
});

describe('explainRejectedConnection', () => {
  const srcH = (nodeId: string, id: string | null) => ({ nodeId, id, type: 'source' as const });
  const tgtH = (nodeId: string, id: string | null) => ({ nodeId, id, type: 'target' as const });

  it('classifies a wire-type mismatch with labels, source type, and accepts', () => {
    expect(explainRejectedConnection(srcH('np', 'out'), tgtH('ns', 'inp'), nodes, manifestsById)).toEqual({
      kind: 'type-mismatch',
      sourceLabel: 'Out',
      sourceType: 'X',
      targetLabel: 'In',
      accepts: ['string', 'json', 'number', 'boolean', 'RunError'],
    });
  });

  it('normalizes a drag started from the target side (same result)', () => {
    // xyflow reports the drag ORIGIN as fromHandle — here the user dragged
    // backwards from the input dot to the output dot.
    expect(explainRejectedConnection(tgtH('ns', 'inp'), srcH('np', 'out'), nodes, manifestsById)).toEqual(
      explainRejectedConnection(srcH('np', 'out'), tgtH('ns', 'inp'), nodes, manifestsById),
    );
  });

  it('classifies source-to-source drops as same-side', () => {
    expect(explainRejectedConnection(srcH('np', 'out'), srcH('nc', 'out'), nodes, manifestsById)).toEqual({
      kind: 'same-side',
    });
  });

  it('falls back to generic for an unknown target handle', () => {
    expect(explainRejectedConnection(srcH('np', 'out'), tgtH('nc', 'nope'), nodes, manifestsById)).toEqual({
      kind: 'generic',
    });
  });

  it('falls back to generic for a non-wirable target input (DATA_MAPPER_CONFIG)', () => {
    expect(explainRejectedConnection(srcH('np', 'out'), tgtH('ndm', 'config'), nodes, manifestsById)).toEqual({
      kind: 'generic',
    });
  });

  it('falls back to generic when types are compatible (rejection was for another rule)', () => {
    // e.g. a loop-routing refusal: both handles resolve and types match, so
    // the explainer must NOT claim a type mismatch.
    expect(explainRejectedConnection(srcH('np', 'out'), tgtH('nc', 'inp'), nodes, manifestsById)).toEqual({
      kind: 'generic',
    });
  });

  it('falls back to generic when a manifest has not loaded yet', () => {
    const empty = new Map<string, ComponentManifestDTO>();
    expect(explainRejectedConnection(srcH('np', 'out'), tgtH('ns', 'inp'), nodes, empty)).toEqual({
      kind: 'generic',
    });
  });
});

describe('sanitizeGraphEdges', () => {
  const e = (o: Partial<Edge>): Edge => ({ id: 'e', source: 'np', target: 'nc', sourceHandle: 'out', targetHandle: 'inp', ...o }) as Edge;

  it('keeps a valid component-to-component edge', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({})])).toHaveLength(1);
  });
  it('drops an edge wired into a non-wirable DATA_MAPPER_CONFIG input (the crash vector)', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({ target: 'ndm', targetHandle: 'config' })])).toEqual([]);
  });
  it('keeps an edge into the wirable source HANDLE of the same node', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({ target: 'ndm', targetHandle: 'source' })])).toHaveLength(1);
  });
  it('drops an edge to a missing node', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({ target: 'ghost' })])).toEqual([]);
  });
  it('drops an edge with an unknown target handle', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({ targetHandle: 'nope' })])).toEqual([]);
  });
  it('drops an edge with an unknown source handle', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({ sourceHandle: 'nope' })])).toEqual([]);
  });
  it('keeps a type-mismatched edge into a valid rendered handle (defers to save-time validation)', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({ target: 'ns', targetHandle: 'inp' })])).toHaveLength(1);
  });
  it('keeps an edge touching a legacy/non-component node', () => {
    expect(sanitizeGraphEdges(nodes, manifestsById, [e({ target: 'nl', targetHandle: null })])).toHaveLength(1);
  });
  it('is lenient when the target manifest has not loaded yet', () => {
    const empty = new Map<string, ComponentManifestDTO>();
    expect(sanitizeGraphEdges(nodes, empty, [e({ target: 'ndm', targetHandle: 'config' })])).toHaveLength(1);
  });
});

// ── Loop routing rules ────────────────────────────────────────────────────────

// Shared fixtures for loop tests
const LOOP_A_ID = 'loop-a';
const LOOP_END_A_ID = 'loop-end-a';
const LOOP_B_ID = 'loop-b';
const LOOP_END_B_ID = 'loop-end-b';
const BODY_1_ID = 'body-1';
const BODY_2_ID = 'body-2';
const OUTSIDE_ID = 'outside';

const LOOP_MANIFEST: ComponentManifestDTO = {
  componentId: 'core.loop', vendor: 'core', name: 'loop', displayName: 'Loop', description: '',
  icon: 'repeat', category: ComponentCategoryENUM.LOGIC, kind: ComponentKindENUM.ACTION,
  version: 1, changelog: [],
  inputs: [{ type: InputTypeENUM.HANDLE, name: 'items', displayName: 'Items', accepts: 'json' }],
  outputs: [
    { type: 'HANDLE', name: 'item', displayName: 'Item', handleType: 'json' },
    { type: 'HANDLE', name: 'done', displayName: 'Done', handleType: 'json' },
  ],
};
const LOOP_END_MANIFEST: ComponentManifestDTO = {
  componentId: 'core.loop-end', vendor: 'core', name: 'loop-end', displayName: 'Loop End', description: '',
  icon: '', category: ComponentCategoryENUM.LOGIC, kind: ComponentKindENUM.ACTION,
  version: 1, changelog: [],
  inputs: [{ type: InputTypeENUM.HANDLE, name: 'bodyResult', displayName: 'Body Result', accepts: 'json' }],
  outputs: [],
};
const BODY_MANIFEST: ComponentManifestDTO = {
  componentId: 'core.http', vendor: 'core', name: 'http', displayName: 'HTTP', description: '',
  icon: '', category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION,
  version: 1, changelog: [],
  inputs: [{ type: InputTypeENUM.HANDLE, name: 'inp', displayName: 'In', accepts: 'json' }],
  outputs: [{ type: 'HANDLE', name: 'out', displayName: 'Out', handleType: 'json' }],
};

const loopManifestsById = new Map<string, ComponentManifestDTO>([
  ['core.loop', LOOP_MANIFEST],
  ['core.loop-end', LOOP_END_MANIFEST],
  ['core.http', BODY_MANIFEST],
]);

// Graph: loopA → body1 → body2 → loopEndA
//        loopB → loopEndB (separate, empty body)
//        outside (not inside any loop)
const loopNodes = [
  { id: LOOP_A_ID, type: COMPONENT_NODE_TYPE, data: { componentId: 'core.loop', endVertexId: LOOP_END_A_ID } },
  { id: LOOP_END_A_ID, type: COMPONENT_NODE_TYPE, data: { componentId: 'core.loop-end', loopId: LOOP_A_ID } },
  { id: LOOP_B_ID, type: COMPONENT_NODE_TYPE, data: { componentId: 'core.loop', endVertexId: LOOP_END_B_ID } },
  { id: LOOP_END_B_ID, type: COMPONENT_NODE_TYPE, data: { componentId: 'core.loop-end', loopId: LOOP_B_ID } },
  { id: BODY_1_ID, type: COMPONENT_NODE_TYPE, data: { componentId: 'core.http' } },
  { id: BODY_2_ID, type: COMPONENT_NODE_TYPE, data: { componentId: 'core.http' } },
  { id: OUTSIDE_ID, type: COMPONENT_NODE_TYPE, data: { componentId: 'core.http' } },
];

const loopEdges: Edge[] = [
  { id: 'e1', source: LOOP_A_ID, sourceHandle: 'item', target: BODY_1_ID, targetHandle: 'inp' },
  { id: 'e2', source: BODY_1_ID, sourceHandle: 'out', target: BODY_2_ID, targetHandle: 'inp' },
  { id: 'e3', source: BODY_2_ID, sourceHandle: 'out', target: LOOP_END_A_ID, targetHandle: 'bodyResult' },
  { id: 'e4', source: LOOP_B_ID, sourceHandle: 'item', target: LOOP_END_B_ID, targetHandle: 'bodyResult' },
];

describe('buildIsValidConnection — loop routing rules', () => {
  const isValid = buildIsValidConnection(loopNodes, loopManifestsById, loopEdges);

  // Rule 1: Cross-loop LoopEnd
  it('Rule 1 — rejects: body vertex of Loop A wiring to Loop B LoopEnd', () => {
    expect(isValid({
      source: BODY_1_ID, sourceHandle: 'out',
      target: LOOP_END_B_ID, targetHandle: 'bodyResult',
    })).toBe(false);
  });

  it('Rule 1 — allows: body vertex wiring to its own loop LoopEnd', () => {
    expect(isValid({
      source: BODY_2_ID, sourceHandle: 'out',
      target: LOOP_END_A_ID, targetHandle: 'bodyResult',
    })).toBe(true);
  });

  it('Rule 1 — allows: outside vertex wiring to any LoopEnd (not inside a body)', () => {
    expect(isValid({
      source: OUTSIDE_ID, sourceHandle: 'out',
      target: LOOP_END_B_ID, targetHandle: 'bodyResult',
    })).toBe(true);
  });

  it('Rule 1 — goes by the innermost loop', () => {
    const nested = buildIsValidConnection(loopNodes, loopManifestsById, [
      ...loopEdges,
      { id: 'n1', source: LOOP_A_ID, sourceHandle: 'item', target: LOOP_B_ID },
      { id: 'n2', source: LOOP_END_B_ID, sourceHandle: 'out', target: LOOP_END_A_ID },
      { id: 'n3', source: LOOP_B_ID, sourceHandle: 'item', target: OUTSIDE_ID },
    ]);
    const toEnd = (target: string) => nested({ source: OUTSIDE_ID, sourceHandle: 'out', target, targetHandle: 'bodyResult' });
    expect(toEnd(LOOP_END_B_ID)).toBe(true);
    expect(toEnd(LOOP_END_A_ID)).toBe(false);
  });

  // Rule 2: Loop done → body vertices rejected
  it('Rule 2 — rejects: Loop done connecting to a body vertex', () => {
    expect(isValid({
      source: LOOP_A_ID, sourceHandle: 'done',
      target: BODY_1_ID, targetHandle: 'inp',
    })).toBe(false);
  });

  it('Rule 2 — allows: Loop done connecting to a non-body vertex', () => {
    expect(isValid({
      source: LOOP_A_ID, sourceHandle: 'done',
      target: OUTSIDE_ID, targetHandle: 'inp',
    })).toBe(true);
  });

  it('Rule 2 — allows: Loop done connecting to a side branch, which then also runs after the loop', () => {
    const connections = [...loopEdges, { id: 'side', source: BODY_1_ID, sourceHandle: 'out', target: OUTSIDE_ID, targetHandle: 'inp' }];
    expect(buildIsValidConnection(loopNodes, loopManifestsById, connections)({
      source: LOOP_A_ID, sourceHandle: 'done',
      target: OUTSIDE_ID, targetHandle: 'inp',
    })).toBe(true);
  });

  it('Rule 2 — rejects: Loop done connecting to a step in the body of an earlier loop, which never sees it (web-908-06)', () => {
    const connections = [
      ...loopEdges,
      { id: 'then', source: LOOP_A_ID, sourceHandle: 'done', target: LOOP_B_ID, targetHandle: 'items' },
      { id: 'side1', source: BODY_1_ID, sourceHandle: 'out', target: OUTSIDE_ID, targetHandle: 'other' },
      { id: 'side2', source: BODY_2_ID, sourceHandle: 'out', target: OUTSIDE_ID, targetHandle: 'inp' },
    ];
    const done = { source: LOOP_B_ID, sourceHandle: 'done', target: OUTSIDE_ID, targetHandle: 'inp' };
    expect(isValid(done)).toBe(true);
    expect(buildIsValidConnection(loopNodes, loopManifestsById, connections)(done)).toBe(false);
  });

  // Rule 3: Loop item → anything that may be part of the body
  const item = { source: LOOP_A_ID, sourceHandle: 'item', targetHandle: 'inp' };
  const edge = (source: string, sourceHandle: string, target: string): Edge => ({ id: `${source}-${sourceHandle}-${target}`, source, sourceHandle, target });
  const withEdges = (...more: Edge[]) => buildIsValidConnection(loopNodes, loopManifestsById, [...loopEdges, ...more]);

  it('Rule 3 — allows: Loop item connecting to a new component, before or after that is wired to LoopEnd (web-036-01)', () => {
    const fresh = { ...item, source: LOOP_B_ID, target: OUTSIDE_ID };
    expect(isValid(fresh)).toBe(true);
    expect(withEdges(edge(OUTSIDE_ID, 'out', LOOP_END_B_ID))(fresh)).toBe(true);
    // The other order: the component is in the body, and goes on to its LoopEnd.
    expect(withEdges(edge(LOOP_B_ID, 'item', OUTSIDE_ID))({ source: OUTSIDE_ID, sourceHandle: 'out', target: LOOP_END_B_ID, targetHandle: 'bodyResult' })).toBe(true);
  });

  it('Rule 3 — rejects: Loop item connecting to a step after or before the loop', () => {
    expect(withEdges(edge(LOOP_A_ID, 'done', OUTSIDE_ID))({ ...item, target: OUTSIDE_ID })).toBe(false);
    expect(withEdges(edge(OUTSIDE_ID, 'out', LOOP_A_ID))({ ...item, target: OUTSIDE_ID })).toBe(false);
  });

  it("Rule 3 — rejects: Loop item connecting to another loop's body, unless that loop is around it", () => {
    const intoBody1 = { ...item, source: LOOP_B_ID, target: BODY_1_ID };
    expect(isValid(intoBody1)).toBe(false);
    // loopA → loopB → loopEndB → loopEndA, with a free component behind body-1
    const nested = withEdges(edge(LOOP_A_ID, 'item', LOOP_B_ID), edge(LOOP_END_B_ID, 'out', LOOP_END_A_ID), edge(LOOP_A_ID, 'item', OUTSIDE_ID));
    expect(nested({ ...item, source: LOOP_B_ID, target: OUTSIDE_ID })).toBe(true);
  });

  it('Rule 3 — allows: Loop item connecting to a body vertex', () => {
    expect(isValid({
      source: LOOP_A_ID, sourceHandle: 'item',
      target: BODY_1_ID, targetHandle: 'inp',
    })).toBe(true);
  });

  it('Rule 3 — allows: Loop item connecting directly to LoopEnd (empty body)', () => {
    expect(isValid({
      source: LOOP_B_ID, sourceHandle: 'item',
      target: LOOP_END_B_ID, targetHandle: 'bodyResult',
    })).toBe(true);
  });

  // No-edges back-compat: rules silently skip when edges not supplied
  it('back-compat: loop rules are skipped when edges is not provided', () => {
    const isValidNoEdges = buildIsValidConnection(loopNodes, loopManifestsById);
    // Would fail Rule 3 if edges were present, but defers without them
    expect(isValidNoEdges({
      source: LOOP_A_ID, sourceHandle: 'item',
      target: OUTSIDE_ID, targetHandle: 'inp',
    })).toBe(true);
  });
});

describe('findEnclosingLoopId', () => {
  it('returns the loop ID when a vertex is a body vertex', () => {
    expect(findEnclosingLoopId(BODY_1_ID, loopNodes, loopEdges)).toBe(LOOP_A_ID);
    expect(findEnclosingLoopId(BODY_2_ID, loopNodes, loopEdges)).toBe(LOOP_A_ID);
  });

  it('returns null for a vertex outside any loop', () => {
    expect(findEnclosingLoopId(OUTSIDE_ID, loopNodes, loopEdges)).toBeNull();
  });

  it('returns null for the Loop node itself', () => {
    expect(findEnclosingLoopId(LOOP_A_ID, loopNodes, loopEdges)).toBeNull();
  });

  it('returns null for the LoopEnd node itself', () => {
    expect(findEnclosingLoopId(LOOP_END_A_ID, loopNodes, loopEdges)).toBeNull();
  });
});

describe('buildOnDrop', () => {
  const screenToFlowPosition = vi.fn(() => ({ x: 100, y: 200 }));
  const rfInstance = { screenToFlowPosition } as unknown as {
    screenToFlowPosition: (p: { x: number; y: number }) => { x: number; y: number };
  };

  it('appends a component-typed node with the dragged componentId', () => {
    const setNodes = vi.fn();
    const setDirty = vi.fn();
    const onDrop = buildOnDrop({ rfInstance, setNodes, setDirty });

    const event = {
      preventDefault: vi.fn(),
      clientX: 10, clientY: 20,
      dataTransfer: { getData: vi.fn(() => 'adp.adp_api_request') },
    } as unknown as React.DragEvent<HTMLDivElement>;

    onDrop(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(setDirty).toHaveBeenCalledWith(true);
    expect(setNodes).toHaveBeenCalledTimes(1);
    const firstCall = setNodes.mock.calls[0];
    expect(firstCall).toBeDefined();
    const updater = firstCall![0] as (nds: unknown[]) => unknown[];
    const result = updater([]) as Array<{ type?: string; data?: { componentId?: string } }>;
    expect(result).toHaveLength(1);
    expect(result[0]!.type).toBe(COMPONENT_NODE_TYPE);
    expect(result[0]!.data?.componentId).toBe('adp.adp_api_request');
  });

  it('does nothing when no componentId in dataTransfer', () => {
    const setNodes = vi.fn();
    const setDirty = vi.fn();
    const onDrop = buildOnDrop({ rfInstance, setNodes, setDirty });
    const event = {
      preventDefault: vi.fn(), clientX: 0, clientY: 0,
      dataTransfer: { getData: vi.fn(() => '') },
    } as unknown as React.DragEvent<HTMLDivElement>;
    onDrop(event);
    expect(setNodes).not.toHaveBeenCalled();
    expect(setDirty).not.toHaveBeenCalled();
  });

  it('seeds an empty DataMapperConfigDTO when dropping core.data-mapper', () => {
    const setNodes = vi.fn();
    const setDirty = vi.fn();
    const onDrop = buildOnDrop({ rfInstance, setNodes, setDirty });
    const event = {
      preventDefault: vi.fn(),
      clientX: 0, clientY: 0,
      dataTransfer: { getData: vi.fn(() => 'core.data-mapper') },
    } as unknown as React.DragEvent<HTMLDivElement>;
    onDrop(event);
    const updater = setNodes.mock.calls[0]![0] as (nds: unknown[]) => unknown[];
    const result = updater([]) as Array<{ data?: { componentId?: string; config?: { mode?: string; mappings?: unknown[] } } }>;
    expect(result[0]!.data?.componentId).toBe('core.data-mapper');
    expect(result[0]!.data?.config?.mode).toBe('manual');
    expect(result[0]!.data?.config?.mappings).toEqual([]);
  });

  it('does nothing when rfInstance is null', () => {
    const setNodes = vi.fn();
    const setDirty = vi.fn();
    const onDrop = buildOnDrop({ rfInstance: null, setNodes, setDirty });
    const event = {
      preventDefault: vi.fn(), clientX: 0, clientY: 0,
      dataTransfer: { getData: vi.fn(() => 'adp.adp_api_request') },
    } as unknown as React.DragEvent<HTMLDivElement>;
    onDrop(event);
    expect(setNodes).not.toHaveBeenCalled();
  });

  it('paired-drop: dropping core.loop creates Loop + LoopEnd nodes with a stub edge', () => {
    const setNodes = vi.fn();
    const setEdges = vi.fn();
    const setDirty = vi.fn();
    const loopManifest: ComponentManifestDTO = {
      componentId: 'core.loop', vendor: 'core', name: 'loop', displayName: 'Loop', description: '',
      icon: 'repeat', category: ComponentCategoryENUM.LOGIC, kind: ComponentKindENUM.ACTION,
      version: 2, changelog: [], inputs: [], outputs: [
        { type: 'HANDLE', name: 'item', displayName: 'Item', handleType: 'json' },
        { type: 'HANDLE', name: 'done', displayName: 'Done', handleType: 'json' },
      ],
    };
    const loopEndManifest: ComponentManifestDTO = {
      componentId: 'core.loop-end', vendor: 'core', name: 'loop-end', displayName: 'Loop End', description: '',
      icon: '', category: ComponentCategoryENUM.LOGIC, kind: ComponentKindENUM.ACTION,
      version: 2, changelog: [], inputs: [], outputs: [],
    };
    const loopManifestsById = new Map<string, ComponentManifestDTO>([
      ['core.loop', loopManifest],
      ['core.loop-end', loopEndManifest],
    ]);
    const onDrop = buildOnDrop({ rfInstance, setNodes, setEdges, setDirty, manifestsById: loopManifestsById });
    const event = {
      preventDefault: vi.fn(), clientX: 10, clientY: 20,
      dataTransfer: { getData: vi.fn(() => 'core.loop') },
    } as unknown as React.DragEvent<HTMLDivElement>;

    onDrop(event);

    // Two nodes should be added
    expect(setNodes).toHaveBeenCalledTimes(1);
    const nodesUpdater = setNodes.mock.calls[0]![0] as (nds: unknown[]) => unknown[];
    const result = nodesUpdater([]) as Array<{ id: string; data: { componentId: string; endVertexId?: string; loopId?: string } }>;
    expect(result).toHaveLength(2);

    const loopNode = result.find((n) => n.data.componentId === 'core.loop');
    const loopEndNode = result.find((n) => n.data.componentId === 'core.loop-end');
    expect(loopNode).toBeDefined();
    expect(loopEndNode).toBeDefined();

    // Cross-reference IDs
    expect(loopNode!.data.endVertexId).toBe(loopEndNode!.id);
    expect(loopEndNode!.data.loopId).toBe(loopNode!.id);

    // Stub edge: Loop item → LoopEnd bodyResult
    expect(setEdges).toHaveBeenCalledTimes(1);
    const edgesUpdater = setEdges.mock.calls[0]![0] as (eds: unknown[]) => unknown[];
    const edges = edgesUpdater([]) as Array<{ source: string; sourceHandle: string; target: string; targetHandle: string }>;
    expect(edges).toHaveLength(1);
    expect(edges[0]!.source).toBe(loopNode!.id);
    expect(edges[0]!.sourceHandle).toBe('item');
    expect(edges[0]!.target).toBe(loopEndNode!.id);
    expect(edges[0]!.targetHandle).toBe('bodyResult');

    // Version stamped from manifest
    const loopNodeData = loopNode!.data as unknown as { componentVersion: number };
    expect(loopNodeData.componentVersion).toBe(2);

    expect(setDirty).toHaveBeenCalledWith(true);
  });
});

// WEB-XUX-004: insertComponentAtPosition is the position-agnostic core
// buildOnDrop delegates to; the palette's keyboard/click "add" affordance
// calls it directly with an approximated position instead of a drag event.
describe('insertComponentAtPosition', () => {
  it('appends a component-typed node at the given position', () => {
    const setNodes = vi.fn();
    const setDirty = vi.fn();
    insertComponentAtPosition('adp.adp_api_request', { x: 42, y: 84 }, { setNodes, setDirty });

    expect(setDirty).toHaveBeenCalledWith(true);
    expect(setNodes).toHaveBeenCalledTimes(1);
    const updater = setNodes.mock.calls[0]![0] as (nds: unknown[]) => unknown[];
    const result = updater([]) as Array<{ type?: string; position?: { x: number; y: number }; data?: { componentId?: string } }>;
    expect(result).toHaveLength(1);
    expect(result[0]!.type).toBe(COMPONENT_NODE_TYPE);
    expect(result[0]!.position).toEqual({ x: 42, y: 84 });
    expect(result[0]!.data?.componentId).toBe('adp.adp_api_request');
  });

  it('paired-inserts core.loop with a Loop + LoopEnd node and a stub edge', () => {
    const setNodes = vi.fn();
    const setEdges = vi.fn();
    const setDirty = vi.fn();
    const loopManifest: ComponentManifestDTO = {
      componentId: 'core.loop', vendor: 'core', name: 'loop', displayName: 'Loop', description: '',
      icon: 'repeat', category: ComponentCategoryENUM.LOGIC, kind: ComponentKindENUM.ACTION,
      version: 1, changelog: [], inputs: [], outputs: [],
    };
    const loopManifestsById = new Map<string, ComponentManifestDTO>([['core.loop', loopManifest]]);

    insertComponentAtPosition('core.loop', { x: 0, y: 0 }, { setNodes, setEdges, setDirty, manifestsById: loopManifestsById });

    expect(setNodes).toHaveBeenCalledTimes(1);
    const result = (setNodes.mock.calls[0]![0] as (nds: unknown[]) => unknown[])([]) as Array<{ data: { componentId: string } }>;
    expect(result).toHaveLength(2);
    expect(setEdges).toHaveBeenCalledTimes(1);
    expect(setDirty).toHaveBeenCalledWith(true);
  });
});

describe('buildIsValidConnection — error handles', () => {
  const ERROR_PRODUCER: ComponentManifestDTO = {
    componentId: 'ep', vendor: 'v', name: 'ep', displayName: 'EP', description: '', icon: '',
    category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
    changelog: [],
    inputs: [],
    outputs: [{ type: 'HANDLE', name: '__error__', displayName: 'Error', handleType: 'RunError', errorPort: true }],
  };
  const DATA_CONSUMER: ComponentManifestDTO = {
    componentId: 'dc', vendor: 'v', name: 'dc', displayName: 'DC', description: '', icon: '',
    category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
    changelog: [],
    inputs: [{ type: InputTypeENUM.DATA, name: 'data', displayName: 'Data' }],
    outputs: [],
  };
  const HANDLE_CONSUMER: ComponentManifestDTO = {
    componentId: 'hc', vendor: 'v', name: 'hc', displayName: 'HC', description: '', icon: '',
    category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
    changelog: [],
    inputs: [{ type: InputTypeENUM.HANDLE, name: 'caught', displayName: 'Caught', accepts: 'RunError' }],
    outputs: [],
  };

  const errorManifests = new Map<string, ComponentManifestDTO>([
    ['ep', ERROR_PRODUCER], ['dc', DATA_CONSUMER], ['hc', HANDLE_CONSUMER],
  ]);
  const errorNodes = [
    { id: 'nep', type: COMPONENT_NODE_TYPE, data: { componentId: 'ep' } },
    { id: 'ndc', type: COMPONENT_NODE_TYPE, data: { componentId: 'dc' } },
    { id: 'nhc', type: COMPONENT_NODE_TYPE, data: { componentId: 'hc' } },
    { id: 'ns', type: COMPONENT_NODE_TYPE, data: { componentId: 'cs' } },
  ];
  // Include STRING_CONSUMER in manifests for the string-accepts test
  const allManifests = new Map([...errorManifests, ['cs', STRING_CONSUMER]]);
  const ok = buildIsValidConnection(errorNodes, allManifests);

  it('allows error handle to connect to DATA input', () => {
    expect(ok({ source: 'nep', target: 'ndc', sourceHandle: '__error__', targetHandle: 'data' })).toBe(true);
  });

  it('allows error handle to connect to HANDLE input accepting RunError', () => {
    expect(ok({ source: 'nep', target: 'nhc', sourceHandle: '__error__', targetHandle: 'caught' })).toBe(true);
  });

  it('allows error handle to connect to STRING input (RunError is in STRING accepts list)', () => {
    // STRING inputs accept RunError per handle-compat.ts effectiveAcceptsForInput
    expect(ok({ source: 'nep', target: 'ns', sourceHandle: '__error__', targetHandle: 'inp' })).toBe(true);
  });
});

describe('isInputActive', () => {
  const gated = (activeWhen: Record<string, string | number | boolean> | undefined): InputDefinitionDTO =>
    ({
      type: InputTypeENUM.CONNECTOR_INSTANCE,
      name: 'cred',
      displayName: 'Cred',
      vendor: 'openai',
      activeWhen,
    }) as unknown as InputDefinitionDTO;

  it('returns true when activeWhen is undefined', () => {
    expect(isInputActive(gated(undefined), { provider: 'anthropic' }, [])).toBe(true);
  });

  it('returns true when every (k,v) in activeWhen matches data', () => {
    expect(isInputActive(gated({ provider: 'openai' }), { provider: 'openai' }, [])).toBe(true);
  });

  it('returns false when any key in activeWhen mismatches', () => {
    expect(isInputActive(gated({ provider: 'openai' }), { provider: 'anthropic' }, [])).toBe(false);
  });

  it('returns false when the gating key is missing from data', () => {
    expect(isInputActive(gated({ provider: 'openai' }), {}, [])).toBe(false);
  });

  it('uses strict equality — number and boolean comparisons are not coerced', () => {
    expect(isInputActive(gated({ retries: 3 }), { retries: 3 }, [])).toBe(true);
    expect(isInputActive(gated({ retries: 3 }), { retries: '3' }, [])).toBe(false);
    expect(isInputActive(gated({ enabled: true }), { enabled: true }, [])).toBe(true);
    expect(isInputActive(gated({ enabled: true }), { enabled: 'true' }, [])).toBe(false);
  });

  it('requires ALL keys to match (multi-key activeWhen)', () => {
    const input = gated({ provider: 'openai', tier: 'pro' });
    expect(isInputActive(input, { provider: 'openai', tier: 'pro' }, [])).toBe(true);
    expect(isInputActive(input, { provider: 'openai', tier: 'free' }, [])).toBe(false);
  });

  // The editor does not store a choice that was left at its default, and a run takes the default (svc-927-01).
  it('goes by the default of the choice that is not stored', () => {
    const inputs = [{ type: InputTypeENUM.DROPDOWN, name: 'provider', displayName: 'Provider', options: ['openai', 'cohere'], value: 'openai' }] as InputDefinitionDTO[];
    expect(isInputActive(gated({ provider: 'openai' }), {}, inputs)).toBe(true);
    expect(isInputActive(gated({ provider: 'cohere' }), {}, inputs)).toBe(false);
    expect(isInputActive(gated({ provider: 'openai' }), { provider: 'cohere' }, inputs)).toBe(false);
  });
});

describe('mayBecomeActive: a choice that another step supplies (svc-940-01)', () => {
  const inputs = [
    { type: InputTypeENUM.DROPDOWN, name: 'mode', displayName: 'Mode', options: ['a', 'b'], value: 'a', activeWhen: { mode2: 'x' } },
    { type: InputTypeENUM.DROPDOWN, name: 'mode2', displayName: 'Mode 2', options: ['x'], value: 'x', activeWhen: { mode: 'a' } },
    { type: InputTypeENUM.HANDLE, name: 'inp', displayName: 'In', accepts: 'X', activeWhen: { mode: 'b' } },
  ] as unknown as InputDefinitionDTO[];
  const inp = inputs[2]!;

  it('goes by the stored choice or its default without an edge', () => {
    expect([{}, { mode: 'a' }, { mode: 'b' }].map((data) => mayBecomeActive(inp, data, inputs, new Set()))).toEqual([false, false, true]);
    expect(mayBecomeActive(inp, { mode: 'a' }, inputs, new Set(['mode']))).toBe(true);
  });

  it('ends for conditions that go round in a circle', () => {
    expect(openConditionsOf(inp, inputs, new Set())).toEqual([]);
    expect(openConditionsOf(inp, inputs, new Set(['mode2']))).toEqual(['Mode 2: x']);
  });

  it('lets an edge end where the canvas now draws a handle', () => {
    const gated = new Map([['p', PRODUCER], ['g', { ...CONSUMER, componentId: 'g', inputs }]]);
    const steps = [{ id: 'np', type: 'component', data: { componentId: 'p' } }, { id: 'ng', type: 'component', data: { componentId: 'g', mode: 'a' } }].map((n) => ({ ...n, type: nodes[0]!.type }));
    const edge = { source: 'np', sourceHandle: 'out', target: 'ng', targetHandle: 'inp' };
    const choice = { id: 'e', ...edge, targetHandle: 'mode' };
    expect(buildIsValidConnection(steps, gated, [])(edge)).toBe(false);
    expect(buildIsValidConnection(steps, gated, [choice])(edge)).toBe(true);
  });
});

describe('findNonOverlappingPosition', () => {
  const overlaps = (
    a: { position: { x: number; y: number }; measured?: { width?: number; height?: number } },
    b: { position: { x: number; y: number }; measured?: { width?: number; height?: number } },
  ) => {
    const aw = a.measured?.width ?? DEFAULT_NODE_WIDTH;
    const ah = a.measured?.height ?? DEFAULT_NODE_HEIGHT;
    const bw = b.measured?.width ?? DEFAULT_NODE_WIDTH;
    const bh = b.measured?.height ?? DEFAULT_NODE_HEIGHT;
    return !(
      a.position.x + aw + NODE_GAP_X <= b.position.x ||
      b.position.x + bw + NODE_GAP_X <= a.position.x ||
      a.position.y + ah + NODE_GAP_Y <= b.position.y ||
      b.position.y + bh + NODE_GAP_Y <= a.position.y
    );
  };

  it('places 25 nodes with tall measured heights without overlapping existing ones', () => {
    const base = { x: 100, y: 100 };
    const heights = [320, 600, 1000, 420];
    const placed: Array<{ position: { x: number; y: number }; measured?: { width?: number; height?: number } }> = [];

    for (let i = 0; i < 25; i += 1) {
      const h = heights[i % heights.length]!;
      const next = findNonOverlappingPosition(base, placed, { width: DEFAULT_NODE_WIDTH, height: h });
      const candidate = { position: next, measured: { width: DEFAULT_NODE_WIDTH, height: h } };
      for (const existing of placed) {
        expect(overlaps(candidate, existing)).toBe(false);
      }
      placed.push(candidate);
    }

    expect(placed[0]!.position).toEqual({ x: 100, y: 100 });
    expect(placed[1]!.position).toEqual({ x: 100 + DEFAULT_NODE_WIDTH + NODE_GAP_X, y: 100 });
    // Second row must clear the 1000px card in row 1.
    expect(placed[4]!.position.y).toBeGreaterThanOrEqual(100 + 1000 + NODE_GAP_Y);
  });
});

describe('layoutCanvasNodes', () => {
  it('lays out branching and disconnected nodes of varying heights without overlap and preserves data', () => {
    const input: Node[] = [
      { id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' }, measured: { width: 280, height: 180 } },
      { id: 'b', position: { x: 0, y: 0 }, data: { label: 'B' }, measured: { width: 280, height: 550 } },
      { id: 'c', position: { x: 0, y: 0 }, data: { label: 'C' }, measured: { width: 280, height: 900 } },
      { id: 'd', position: { x: 0, y: 0 }, data: { label: 'D' }, measured: { width: 280, height: 240 } },
    ];
    const edgeList: Edge[] = [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'a', target: 'c' },
    ];

    const laidOut = layoutCanvasNodes(input, edgeList);
    expect(laidOut.map((n) => ({ id: n.id, data: n.data }))).toEqual(input.map((n) => ({ id: n.id, data: n.data })));

    for (let i = 0; i < laidOut.length; i += 1) {
      for (let j = i + 1; j < laidOut.length; j += 1) {
        const a = laidOut[i]!;
        const b = laidOut[j]!;
        const aw = a.measured?.width ?? DEFAULT_NODE_WIDTH;
        const ah = a.measured?.height ?? DEFAULT_NODE_HEIGHT;
        const bw = b.measured?.width ?? DEFAULT_NODE_WIDTH;
        const bh = b.measured?.height ?? DEFAULT_NODE_HEIGHT;
        const collides = !(
          a.position.x + aw <= b.position.x ||
          b.position.x + bw <= a.position.x ||
          a.position.y + ah <= b.position.y ||
          b.position.y + bh <= a.position.y
        );
        expect(collides).toBe(false);
      }
    }
  });
});

describe('findDroppedSameSideHandle', () => {
  it('returns true when dropped near another handle of the same side and false otherwise', () => {
    const otherSource = document.createElement('div');
    otherSource.className = 'react-flow__handle source';
    otherSource.setAttribute('data-nodeid', 'n2');
    otherSource.setAttribute('data-handleid', 'out');
    otherSource.getBoundingClientRect = () => ({ left: 100, top: 100, width: 10, height: 10, right: 110, bottom: 110, x: 100, y: 100, toJSON: () => ({}) });

    const otherTarget = document.createElement('div');
    otherTarget.className = 'react-flow__handle target';
    otherTarget.setAttribute('data-nodeid', 'n3');
    otherTarget.setAttribute('data-handleid', 'in');
    otherTarget.getBoundingClientRect = () => ({ left: 200, top: 100, width: 10, height: 10, right: 210, bottom: 110, x: 200, y: 100, toJSON: () => ({}) });

    const selfSource = document.createElement('div');
    selfSource.className = 'react-flow__handle source';
    selfSource.setAttribute('data-nodeid', 'n1');
    selfSource.setAttribute('data-handleid', 'out');
    selfSource.getBoundingClientRect = () => ({ left: 300, top: 100, width: 10, height: 10, right: 310, bottom: 110, x: 300, y: 100, toJSON: () => ({}) });

    document.body.append(otherSource, otherTarget, selfSource);
    try {
      const from = { nodeId: 'n1', id: 'out', type: 'source' as const };
      expect(findDroppedSameSideHandle(new MouseEvent('mouseup', { clientX: 115, clientY: 105 }), from)).toBe(true);
      expect(findDroppedSameSideHandle(new MouseEvent('mouseup', { clientX: 205, clientY: 105 }), from)).toBe(false);
      expect(findDroppedSameSideHandle(new MouseEvent('mouseup', { clientX: 305, clientY: 105 }), from)).toBe(false);
      expect(findDroppedSameSideHandle(new MouseEvent('mouseup', { clientX: 500, clientY: 500 }), from)).toBe(false);
    } finally {
      otherSource.remove();
      otherTarget.remove();
      selfSource.remove();
    }
  });
});

describe('insertComponentAtPosition — schedule timezone default', () => {
  it('seeds browser timezone on newly inserted schedule trigger nodes', () => {
    let nodes: Node[] = [];
    insertComponentAtPosition('generic.schedule_trigger', { x: 10, y: 20 }, {
      setNodes: (updater) => {
        nodes = updater(nodes);
      },
      setDirty: vi.fn(),
    });
    expect(nodes).toHaveLength(1);
    expect(nodes[0]?.data).toMatchObject({
      componentId: 'generic.schedule_trigger',
      timezone: getBrowserTimezone(),
    });
  });
});
