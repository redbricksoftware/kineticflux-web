import { describe, it, expect } from 'vitest';
import { applyUpgrade } from './applyUpgrade';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { Node } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';

const liveManifest: ComponentManifestDTO = {
  componentId: 'test.x',
  vendor: 'test',
  name: 'x',
  displayName: 'X',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION,
  version: 2,
  changelog: [{ version: 2, breaking: false, summary: '+retries', releasedAt: '2026-05-15' }],
  inputs: [{ name: 'message', type: InputTypeENUM.STRING, required: true, displayName: 'Message' }],
  outputs: [],
};

const node: Node<ComponentNodeData> = {
  id: 'v1',
  type: 'component',
  position: { x: 0, y: 0 },
  data: { componentId: 'test.x', componentVersion: 1, message: 'hi' },
};

describe('applyUpgrade', () => {
  it('returns the new node with stamped componentVersion and review/dropped lists', () => {
    const out = applyUpgrade(node, liveManifest);
    expect(out.node.data).toMatchObject({
      componentId: 'test.x',
      componentVersion: 2,
      message: 'hi',
    });
    expect(out.requiresReview).toEqual([]);
    expect(out.droppedInputs).toEqual([]);
  });

  it('drops inputs no longer in the manifest', () => {
    const nodeWithExtra: Node<ComponentNodeData> = {
      ...node,
      data: { ...node.data, oldField: 'value' },
    };
    const out = applyUpgrade(nodeWithExtra, liveManifest);
    expect(out.droppedInputs).toContain('oldField');
    expect((out.node.data as Record<string, unknown>).oldField).toBeUndefined();
  });

  it('flags newly required missing inputs for review', () => {
    const nodeWithoutMessage: Node<ComponentNodeData> = {
      ...node,
      data: { componentId: 'test.x', componentVersion: 1 },
    };
    const out = applyUpgrade(nodeWithoutMessage, liveManifest);
    expect(out.requiresReview).toContain('message');
  });

  it('preserves the node position and id', () => {
    const out = applyUpgrade(node, liveManifest);
    expect(out.node.id).toBe('v1');
    expect(out.node.position).toEqual({ x: 0, y: 0 });
  });

  it('preserves a CONNECTOR_INSTANCE binding across upgrade (web-27-F1 regression guard)', () => {
    const connectorManifest: ComponentManifestDTO = {
      ...liveManifest,
      inputs: [
        { name: 'message', type: InputTypeENUM.STRING, required: true, displayName: 'Message' },
        { name: 'connectorInstanceId', type: InputTypeENUM.CONNECTOR_INSTANCE, required: true, displayName: 'Connector', vendor: 'slack' },
      ],
    };
    const connectorNode: Node<ComponentNodeData> = {
      ...node,
      data: { componentId: 'test.x', componentVersion: 1, message: 'hi', connectorInstanceId: 'abc-123' },
    };
    const out = applyUpgrade(connectorNode, connectorManifest);
    expect((out.node.data as Record<string, unknown>).connectorInstanceId).toBe('abc-123');
    expect(out.requiresReview).not.toContain('connectorInstanceId');
    expect(out.droppedInputs).not.toContain('connectorInstanceId');
  });

  it('preserves a JSON_SCHEMA input value across upgrade (web-27-F1 regression guard)', () => {
    const schemaManifest: ComponentManifestDTO = {
      ...liveManifest,
      inputs: [
        { name: 'message', type: InputTypeENUM.STRING, required: true, displayName: 'Message' },
        { name: 'schema', type: InputTypeENUM.JSON_SCHEMA, required: false, displayName: 'Schema' },
      ],
    };
    const schemaValue = { type: 'object', properties: { id: { type: 'string' } } };
    const schemaNode: Node<ComponentNodeData> = {
      ...node,
      data: { componentId: 'test.x', componentVersion: 1, message: 'hi', schema: schemaValue },
    };
    const out = applyUpgrade(schemaNode, schemaManifest);
    expect((out.node.data as Record<string, unknown>).schema).toEqual(schemaValue);
    expect(out.requiresReview).not.toContain('schema');
    expect(out.droppedInputs).not.toContain('schema');
  });
});
