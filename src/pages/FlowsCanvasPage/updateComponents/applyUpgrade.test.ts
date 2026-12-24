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

  it('takes out a value of a type that the input does not have any more: the runner refuses a null there (web-906-05)', () => {
    const inputs = [...liveManifest.inputs, { name: 'mode', type: InputTypeENUM.DROPDOWN, options: ['a', 'b'], displayName: 'Mode' }];
    const out = applyUpgrade({ ...node, data: { ...node.data, message: ['hi'], mode: 1 } }, { ...liveManifest, inputs } as ComponentManifestDTO);
    expect(out.requiresReview).toEqual(['message', 'mode']);
    expect(Object.keys(out.node.data).sort()).toEqual(['componentId', 'componentVersion']);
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

  // web-048-02: what belongs to the step and not to the component stays.
  it('keeps the error policy, sample outputs and trigger config, and does not call them removed inputs', () => {
    const kept = {
      errorPolicy: { retryOnFail: true, maxTries: 4, waitBetweenTriesMs: 500, onError: 'continue' as const },
      __sampleOutputs: [{ id: 's1', output: { ok: true } }],
      config: { path: '/hook' },
    };
    const out = applyUpgrade({ ...node, data: { ...node.data, ...kept, oldField: 1 } }, liveManifest);
    expect(out.node.data).toEqual({ componentId: 'test.x', componentVersion: 2, message: 'hi', ...kept });
    expect(out.droppedInputs).toEqual(['oldField']);
    expect(out.requiresReview).toEqual([]);
  });

  it('keeps an array in a DATA input: save and run accept it, and a flow trigger keeps its fields there', () => {
    const fields = [{ name: 'orderId', type: 'string' }];
    const manifest: ComponentManifestDTO = {
      ...liveManifest,
      inputs: [{ name: '__inputs', type: InputTypeENUM.DATA, required: false, displayName: 'Inputs' }],
    };
    const data = { componentId: 'test.x', componentVersion: 1, __inputs: fields };
    const out = applyUpgrade({ ...node, data }, manifest);
    expect((out.node.data as Record<string, unknown>).__inputs).toEqual(fields);
    expect(out.requiresReview).toEqual([]);
  });

  // runner-193-01: XML Parse keeps a list and text in such inputs, the LLM step a number.
  it.each([
    ['text', '<r>1</r>'],
    ['a template', '{{a.out}}'],
    ['a number', 0.7],
    ['zero', 0],
    ['a boolean', false],
    ['an object', { a: [1] }],
    ['a list', ['item', 'row']],
  ])('keeps %s in a DATA input', (_label, value) => {
    const manifest: ComponentManifestDTO = {
      ...liveManifest,
      inputs: [{ name: 'data', type: InputTypeENUM.DATA, required: true, displayName: 'Data' }],
    };
    const out = applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, data: value } }, manifest);
    expect((out.node.data as Record<string, unknown>).data).toEqual(value);
    expect(out.requiresReview).toEqual([]);
    expect(out.droppedInputs).toEqual([]);
  });

  describe('a choice that the new version does not offer any more (svc refuses it with INVALID_ENUM_VALUE)', () => {
    const upgrade = (inputs: object[], data: object, wired?: ReadonlySet<string>) =>
      applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, ...data } }, { ...liveManifest, inputs } as ComponentManifestDTO, wired);
    const choice = { name: 'mode', type: InputTypeENUM.DROPDOWN, displayName: 'Mode', options: ['a', 'b'] };

    it.each([
      ['a dropdown', choice, 'gone', 'gone', undefined],
      ['tabs', { ...choice, type: InputTypeENUM.TAB }, 'gone', 'gone', undefined],
      ['a list of choices, of which the others stay', { ...choice, type: InputTypeENUM.MULTISELECT }, ['a', 'gone', 'b', 'old'], ['gone', 'old'], ['a', 'b']],
      ['a list of choices without one that stays', { ...choice, type: InputTypeENUM.MULTISELECT }, ['gone'], ['gone'], undefined],
      ['a dropdown that depends on another field', { ...choice, dependsOn: ['kind'], optionsByDep: { x: ['c'] } }, 'a', 'a', undefined],
    ])('is lost: %s', (_what, input, value, lost, left) => {
      const out = upgrade([{ name: 'kind', type: InputTypeENUM.STRING, displayName: 'Kind' }, input], { kind: 'x', mode: value });
      expect(out.lost).toEqual([expect.objectContaining({ name: 'mode', label: 'Mode', value: lost })]);
      expect(out.requiresReview).toEqual(['mode']);
      expect((out.node.data as Record<string, unknown>).mode).toEqual(left);
    });

    it.each([
      ['one that is offered', choice, 'b'],
      ['none', choice, ''],
      ['an empty list', { ...choice, type: InputTypeENUM.MULTISELECT }, []],
      ['one of a list that svc loads', { ...choice, loadOptions: { source: 'svc', allowedHosts: [] } }, 'mine'],
      ['one of the list of the other field', { ...choice, dependsOn: ['kind'], optionsByDep: { x: ['c'] } }, 'c'],
    ])('stays: %s', (_what, input, value) => {
      const out = upgrade([{ name: 'kind', type: InputTypeENUM.STRING, displayName: 'Kind' }, input], { kind: 'x', mode: value });
      expect(out.lost).toEqual([]);
      expect((out.node.data as Record<string, unknown>).mode).toEqual(value);
    });
  });

  it.each([
    ['is lost, for the canvas supplies no default for it', new Set(['provider']), {}, ['mine']],
    ['stays, when the list is loaded for the stored provider', new Set(['provider']), { provider: 'ollama' }, []],
    ['stays, when it is offered for the default provider', new Set<string>(), {}, []],
  ])('a stored model with a provider from a wire %s', (_what, wired, data, lost) => {
    const inputs = [
      { name: 'provider', type: InputTypeENUM.DROPDOWN, displayName: 'P', options: ['ollama', 'openai'], value: 'ollama' },
      { name: 'model', type: InputTypeENUM.DROPDOWN, displayName: 'M', options: ['gpt'], dependsOn: ['provider'], optionsByDep: { openai: ['gpt'] }, loadOptions: { source: 'svc', allowedHosts: [], activeWhen: { provider: 'ollama' } } },
    ];
    const out = applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, model: 'mine', ...data } } as Node<ComponentNodeData>, { ...liveManifest, inputs } as ComponentManifestDTO, wired);
    expect(out.lost.map((l) => l.value)).toEqual(lost);
  });

  it('takes the list of the default of another field, unless a wire supplies that field', () => {
    const inputs = [
      { name: 'kind', type: InputTypeENUM.DROPDOWN, displayName: 'K', options: ['x', 'y'], value: 'x' },
      { name: 'mode', type: InputTypeENUM.DROPDOWN, displayName: 'M', options: ['b'], dependsOn: ['kind'], optionsByDep: { x: ['a'] } },
    ];
    const lost = (wired: string[]) => applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, mode: 'a' } } as Node<ComponentNodeData>, { ...liveManifest, inputs } as ComponentManifestDTO, new Set(wired)).lost.length;
    expect([lost([]), lost(['kind'])]).toEqual([0, 1]);
  });

  it.each([InputTypeENUM.SECRET, InputTypeENUM.SECRET_FILE])('a typed text in an input that holds a saved secret now is lost, and the input is needed (%s)', (type) => {
    const id = '0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c3e';
    const manifest = { ...liveManifest, inputs: [{ name: 'password', type, required: true, displayName: 'Password' }] } as ComponentManifestDTO;
    const upgrade = (password: unknown) => applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, password } }, manifest);
    const typed = upgrade('hunter2');
    expect(typed.node.data).not.toHaveProperty('password');
    expect(typed.lost).toEqual([{ name: 'password', label: 'Password', value: 'hunter2', isSecret: true }]);
    expect(typed.needed).toEqual([{ name: 'password', label: 'Password' }]);
    const saved = upgrade(id);
    expect(saved.node.data).toMatchObject({ password: id });
    expect([saved.lost, saved.needed]).toEqual([[], []]);
    expect(upgrade('').lost).toEqual([]);
  });

  it('an id that is none of the saved secrets was typed: it is lost, once they are known', () => {
    const id = '0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c3e';
    const manifest = { ...liveManifest, inputs: [{ name: 'password', type: InputTypeENUM.SECRET, required: true, displayName: 'Password' }] } as ComponentManifestDTO;
    const old = { ...node, data: { componentId: 'test.x', componentVersion: 1, password: id } };
    expect(applyUpgrade(old, manifest, new Set(), new Set([id])).lost).toEqual([]);
    const typed = applyUpgrade(old, manifest, new Set(), new Set());
    expect(typed.lost).toEqual([{ name: 'password', label: 'Password', value: id, isSecret: true }]);
    expect(typed.needed).toHaveLength(1);
  });

  it('a number with decimals in a whole-number input is lost, for svc refuses it', () => {
    const manifest = { ...liveManifest, inputs: [{ name: 'count', type: InputTypeENUM.INTEGER, displayName: 'Count' }] } as ComponentManifestDTO;
    const upgrade = (count: unknown) => applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, count } }, manifest);
    expect(upgrade(1.5).lost).toEqual([{ name: 'count', label: 'Count', value: 1.5, isSecret: false }]);
    expect(upgrade(3).node.data).toMatchObject({ count: 3 });
  });

  it('leaves out a null, which svc refuses, without calling it lost; a DATA input takes any JSON', () => {
    const inputs = [{ name: 'message', type: InputTypeENUM.STRING, displayName: 'M' }, { name: 'body', type: InputTypeENUM.DATA, displayName: 'B' }, { name: 'off', type: InputTypeENUM.STRING, displayName: 'O', activeWhen: { message: 'x' } }];
    const out = applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, message: null, body: null, off: null } }, { ...liveManifest, inputs } as ComponentManifestDTO);
    expect(out.node.data).toEqual({ componentId: 'test.x', componentVersion: 2, body: null });
    expect([out.lost, out.requiresReview]).toEqual([[], []]);
  });

  it('does not need an input that does not apply', () => {
    const inputs = [{ name: 'mode', type: InputTypeENUM.STRING, displayName: 'Mode', value: 'a' }, { name: 'limit', type: InputTypeENUM.INTEGER, required: true, displayName: 'L', activeWhen: { mode: 'b' } }];
    const needed = (data: object, wired: string[] = []) => applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, ...data } }, { ...liveManifest, inputs } as ComponentManifestDTO, new Set(wired)).needed.length;
    // Which it is, only a run knows when a wire supplies the choice; svc asks for nothing then.
    expect([needed({}), needed({ mode: 'b' }), needed({ mode: 'a' }, ['mode']), needed({}, ['mode'])]).toEqual([0, 1, 0, 0]);
  });

  it('names the inputs that the new version needs, also one that is lost, but not one that a wire or a default supplies', () => {
    const input = (name: string, more = {}) => ({ name, type: InputTypeENUM.STRING, required: true, displayName: name.toUpperCase(), ...more });
    const inputs = [input('empty'), input('blank'), input('wired'), input('preset', { value: 'x' }), input('free', { required: false }), input('list'), input('filled')];
    const out = applyUpgrade(
      { ...node, data: { componentId: 'test.x', componentVersion: 1, blank: '', list: ['a'], filled: 'f' } } as Node<ComponentNodeData>,
      { ...liveManifest, inputs } as ComponentManifestDTO, new Set(['wired']),
    );
    expect(out.needed).toEqual([{ name: 'empty', label: 'EMPTY' }, { name: 'blank', label: 'BLANK' }, { name: 'list', label: 'LIST' }]);
    expect(out.lost.map((l) => l.name)).toEqual(['list']);
    expect(out.requiresReview).toEqual(['empty', 'blank', 'list']);
  });

  it('leaves an input alone that is hidden by activeWhen, as the runner does', () => {
    const manifest: ComponentManifestDTO = {
      ...liveManifest,
      inputs: [
        { name: 'mode', type: InputTypeENUM.STRING, required: true, displayName: 'Mode' },
        { name: 'limit', type: InputTypeENUM.INTEGER, required: true, displayName: 'Limit', activeWhen: { mode: 'b' } },
      ],
    };
    const upgrade = (data: Record<string, unknown>) =>
      applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, ...data } }, manifest);
    const hidden = upgrade({ mode: 'a', limit: '5' });
    expect((hidden.node.data as Record<string, unknown>).limit).toBe('5');
    expect(hidden.requiresReview).toEqual([]);
    expect(upgrade({ mode: 'a' }).requiresReview).toEqual([]);
    expect(upgrade({ mode: 'b' }).requiresReview).toEqual(['limit']);
    // The choice comes from another step: the canvas shows the input, a wrong value would fail the run, a missing one is no error of publish.
    const wired = (data: Record<string, unknown>) => applyUpgrade({ ...node, data: { componentId: 'test.x', componentVersion: 1, ...data } }, manifest, new Set(['mode']));
    expect(wired({ mode: 'a', limit: 'five' }).lost).toMatchObject([{ name: 'limit', value: 'five' }]);
    expect(wired({ limit: 5 }).lost).toEqual([]);
  });
});
