import { describe, it, expect, vi } from 'vitest';
import type React from 'react';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { buildIsValidConnection, buildOnDrop, isInputActive } from './canvasHelpers';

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
const manifestsById = new Map<string, ComponentManifestDTO>([
  ['p', PRODUCER], ['c', CONSUMER], ['cs', STRING_CONSUMER],
]);

const nodes = [
  { id: 'np', type: COMPONENT_NODE_TYPE, data: { componentId: 'p' } },
  { id: 'nc', type: COMPONENT_NODE_TYPE, data: { componentId: 'c' } },
  { id: 'ns', type: COMPONENT_NODE_TYPE, data: { componentId: 'cs' } },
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
    expect(isInputActive(gated(undefined), { provider: 'anthropic' })).toBe(true);
  });

  it('returns true when every (k,v) in activeWhen matches data', () => {
    expect(isInputActive(gated({ provider: 'openai' }), { provider: 'openai' })).toBe(true);
  });

  it('returns false when any key in activeWhen mismatches', () => {
    expect(isInputActive(gated({ provider: 'openai' }), { provider: 'anthropic' })).toBe(false);
  });

  it('returns false when the gating key is missing from data', () => {
    expect(isInputActive(gated({ provider: 'openai' }), {})).toBe(false);
  });

  it('uses strict equality — number and boolean comparisons are not coerced', () => {
    expect(isInputActive(gated({ retries: 3 }), { retries: 3 })).toBe(true);
    expect(isInputActive(gated({ retries: 3 }), { retries: '3' })).toBe(false);
    expect(isInputActive(gated({ enabled: true }), { enabled: true })).toBe(true);
    expect(isInputActive(gated({ enabled: true }), { enabled: 'true' })).toBe(false);
  });

  it('requires ALL keys to match (multi-key activeWhen)', () => {
    const input = gated({ provider: 'openai', tier: 'pro' });
    expect(isInputActive(input, { provider: 'openai', tier: 'pro' })).toBe(true);
    expect(isInputActive(input, { provider: 'openai', tier: 'free' })).toBe(false);
  });
});
