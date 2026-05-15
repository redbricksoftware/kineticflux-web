import { describe, it, expect } from 'vitest';
import { applyUpgrade } from './applyUpgrade';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { Node } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';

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
});
