/**
 * WEB-TEST-008: useMapperConfig owns the Data Mapper modal's draft/snapshot
 * with subtle contracts (syncSourceSilently, commit, reference-equality
 * isDirty) that had zero direct test coverage — DataMapperModal.test.tsx only
 * exercises the surrounding modal, never these mutators directly.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';
import { useMapperConfig } from './useMapperConfig';

function makeSchema(fieldName: string): SchemaConfigDTO {
  return {
    kind: 'sample',
    data: { [fieldName]: 'x' },
    inferred: {
      kind: 'object',
      optional: false,
      fields: { [fieldName]: { kind: 'scalar', scalarType: 'string', optional: false } },
    },
  };
}

function makeConfig(overrides: Partial<DataMapperConfigDTO> = {}): DataMapperConfigDTO {
  return {
    mode: 'manual',
    source: makeSchema('firstName'),
    target: makeSchema('FirstName'),
    mappings: [],
    dynamicFields: [],
    outputMode: 'single',
    errorMode: 'fail',
    cacheMode: 'always',
    ...overrides,
  };
}

function makeMapping(overrides: Partial<FieldMappingDTO> = {}): FieldMappingDTO {
  return { id: 'm1', scope: '$', sourcePath: '$.firstName', targetPath: '$.FirstName', transforms: [], ...overrides };
}

function makeDynamicField(overrides: Partial<DynamicFieldDTO> = {}): DynamicFieldDTO {
  return {
    id: 'df1',
    name: 'greeting',
    scope: '$',
    outputType: 'string',
    kind: 'js',
    js: { source: '"hi"' },
    ...overrides,
  };
}

describe('useMapperConfig', () => {
  it('starts with draft === snapshot (not dirty)', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));
    expect(result.current.isDirty).toBe(false);
    expect(result.current.draft).toEqual(initial);
    expect(result.current.snapshot).toEqual(initial);
  });

  it('setSource marks the draft dirty and updates only draft.source', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));
    const nextSource = makeSchema('lastName');
    act(() => result.current.setSource(nextSource));
    expect(result.current.draft.source).toBe(nextSource);
    expect(result.current.snapshot.source).toBe(initial.source);
    expect(result.current.isDirty).toBe(true);
  });

  it('setTarget marks the draft dirty and updates only draft.target', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));
    const nextTarget = makeSchema('LastName');
    act(() => result.current.setTarget(nextTarget));
    expect(result.current.draft.target).toBe(nextTarget);
    expect(result.current.snapshot.target).toBe(initial.target);
    expect(result.current.isDirty).toBe(true);
  });

  it('addMapping / removeMapping / updateMapping mutate draft.mappings and mark dirty', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));

    act(() => result.current.addMapping(makeMapping()));
    expect(result.current.draft.mappings).toHaveLength(1);
    expect(result.current.isDirty).toBe(true);

    act(() => result.current.updateMapping('m1', { targetPath: '$.Other' }));
    expect(result.current.draft.mappings[0]?.targetPath).toBe('$.Other');

    act(() => result.current.removeMapping('m1'));
    expect(result.current.draft.mappings).toHaveLength(0);
  });

  it('addDynamicField / removeDynamicField / updateDynamicField mutate draft.dynamicFields and mark dirty', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));

    act(() => result.current.addDynamicField(makeDynamicField()));
    expect(result.current.draft.dynamicFields).toHaveLength(1);
    expect(result.current.isDirty).toBe(true);

    act(() => result.current.updateDynamicField('df1', { name: 'renamed' }));
    expect(result.current.draft.dynamicFields[0]?.name).toBe('renamed');

    act(() => result.current.removeDynamicField('df1'));
    expect(result.current.draft.dynamicFields).toHaveLength(0);
  });

  it('a renamed dynamic field is renamed wherever it is used (web-908-03)', () => {
    const initial = makeConfig({
      dynamicFields: [
        makeDynamicField({ id: 'd1', name: 'x' }),
        makeDynamicField({ id: 'd2', name: 'xy', kind: 'template', template: { tokens: [{ kind: 'literal', value: 'x ' }, { kind: 'fieldRef', path: '$dynamic.x' }, { kind: 'fieldRef', path: '$.x' }] } }),
        makeDynamicField({ id: 'd3', name: 'j', js: { source: 'return $source.$dynamic.x + $source.$dynamic.xy + $source.x;' } }),
        makeDynamicField({ id: 'd4', name: 'l', kind: 'llm', llm: { prompt: 'Sum {{$dynamic.x}}, {{$dynamic.xy}}', bindings: ['$dynamic.x', '$dynamic.xy'], model: '' } }),
      ],
      mappings: [
        makeMapping({ sourcePath: '$.$dynamic.x', transforms: [{ kind: 'js', source: 'return $source.$dynamic.x;' }] }),
        makeMapping({ id: 'm2', sourcePath: '$.$dynamic.xy' }),
        makeMapping({ id: 'm3', sourcePath: '$.x' }),
      ],
      ai: { prompt: 'Use {{$dynamic.x}}', bindings: ['$dynamic.x'], model: '' },
    });
    const { result } = renderHook(() => useMapperConfig(initial));
    // `$&` has a meaning of its own in a replacement text.
    for (const [name, inText] of [['z', 'z'], ['$$', '$$'], ['x', 'x']] as const) {
      act(() => result.current.updateDynamicField('d1', { name }));
      const { dynamicFields, mappings, ai } = result.current.draft;
      expect(dynamicFields[1]!.template!.tokens).toEqual([{ kind: 'literal', value: 'x ' }, { kind: 'fieldRef', path: `$dynamic.${inText}` }, { kind: 'fieldRef', path: '$.x' }]);
      expect(dynamicFields[2]!.js!.source).toBe(`return $source.$dynamic.${inText} + $source.$dynamic.xy + $source.x;`);
      expect(dynamicFields[3]!.llm).toMatchObject({ prompt: `Sum {{$dynamic.${inText}}}, {{$dynamic.xy}}`, bindings: [`$dynamic.${inText}`, '$dynamic.xy'] });
      expect(mappings.map((m) => m.sourcePath)).toEqual([`$.$dynamic.${inText}`, '$.$dynamic.xy', '$.x']);
      expect(mappings[0]!.transforms).toEqual([{ kind: 'js', source: `return $source.$dynamic.${inText};` }]);
      expect(ai).toMatchObject({ prompt: `Use {{$dynamic.${inText}}}`, bindings: [`$dynamic.${inText}`] });
    }
  });

  it('setMode switches mode and marks dirty', () => {
    const initial = makeConfig({ mode: 'manual' });
    const { result } = renderHook(() => useMapperConfig(initial));
    act(() => result.current.setMode('ai'));
    expect(result.current.draft.mode).toBe('ai');
    expect(result.current.isDirty).toBe(true);
  });

  it('setAiConfig sets draft.ai and marks dirty', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));
    const ai: AiConfigDTO = { prompt: 'Summarize', bindings: 'wholePayload', model: 'gpt-5' };
    act(() => result.current.setAiConfig(ai));
    expect(result.current.draft.ai).toBe(ai);
    expect(result.current.isDirty).toBe(true);
  });

  it('commit() returns the current draft and clears isDirty', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));
    act(() => result.current.addMapping(makeMapping()));
    expect(result.current.isDirty).toBe(true);

    let committed: DataMapperConfigDTO | undefined;
    act(() => { committed = result.current.commit(); });

    expect(committed).toEqual(result.current.snapshot);
    expect(committed?.mappings).toHaveLength(1);
    expect(result.current.isDirty).toBe(false);
  });

  it('reset() replaces both draft and snapshot with the same reference, clearing isDirty', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));
    act(() => result.current.addMapping(makeMapping()));
    expect(result.current.isDirty).toBe(true);

    const next = makeConfig({ mode: 'ai' });
    act(() => result.current.reset(next));
    expect(result.current.draft).toBe(next);
    expect(result.current.snapshot).toBe(next);
    expect(result.current.isDirty).toBe(false);
  });

  // WEB-TEST-008 / doc comment lines 10-16: syncSourceSilently is meant for
  // background upstream refreshes and must not surface as a dirty modal.
  describe('syncSourceSilently', () => {
    it('keeps isDirty false when called on a clean (non-dirty) modal', () => {
      const initial = makeConfig();
      const { result } = renderHook(() => useMapperConfig(initial));
      const refreshed = makeSchema('firstName');
      act(() => result.current.syncSourceSilently(refreshed));
      expect(result.current.draft.source).toBe(refreshed);
      expect(result.current.snapshot.source).toBe(refreshed);
      expect(result.current.isDirty).toBe(false);
    });

    it('does not discard a pending uncommitted edit made before the silent sync', () => {
      const initial = makeConfig();
      const { result } = renderHook(() => useMapperConfig(initial));
      const editedTarget = makeSchema('LastName');
      act(() => result.current.setTarget(editedTarget));
      expect(result.current.draft.target).toBe(editedTarget);

      const refreshed = makeSchema('firstName');
      act(() => result.current.syncSourceSilently(refreshed));

      // The in-progress target edit must survive in draft...
      expect(result.current.draft.target).toBe(editedTarget);
      // ...and must NOT have been persisted into snapshot (per the doc
      // comment: "the last-committed snapshot" is never advanced with an
      // uncommitted draft field as a side effect of a background sync).
      expect(result.current.snapshot.target).toBe(initial.target);
      // The modal must still read as dirty — the user's edit is still unsaved.
      expect(result.current.isDirty).toBe(true);
    });
  });

  it('replaces an existing mapping when adding another to the same target path and supports undo/redo', () => {
    const initial = makeConfig({
      mappings: [makeMapping({ id: 'm1', sourcePath: '$.firstName', targetPath: '$.FirstName' })],
    });
    const { result } = renderHook(() => useMapperConfig(initial));

    expect(result.current.canUndo).toBe(false);
    act(() => result.current.addMapping(makeMapping({ id: 'm2', sourcePath: '$.lastName', targetPath: '$.FirstName' })));
    expect(result.current.draft.mappings).toHaveLength(1);
    expect(result.current.draft.mappings[0]?.sourcePath).toBe('$.lastName');
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.undo());
    expect(result.current.draft.mappings).toHaveLength(1);
    expect(result.current.draft.mappings[0]?.sourcePath).toBe('$.firstName');
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.redo());
    expect(result.current.draft.mappings[0]?.sourcePath).toBe('$.lastName');
  });

  it('setTargetAndAddMapping is a single atomic undo step', () => {
    const initial = makeConfig();
    const { result } = renderHook(() => useMapperConfig(initial));
    const nextTarget = makeSchema('FullName');

    act(() =>
      result.current.setTargetAndAddMapping(nextTarget, makeMapping({ id: 'm2', sourcePath: '$.firstName', targetPath: '$.FullName' })),
    );
    expect(result.current.draft.target).toBe(nextTarget);
    expect(result.current.draft.mappings).toHaveLength(1);

    act(() => result.current.undo());
    expect(result.current.draft.target).toBe(initial.target);
    expect(result.current.draft.mappings).toHaveLength(0);
  });

  describe('fields of an upstream step that arrive late', () => {
    const upstream = (vertexId: string, field?: string): SchemaConfigDTO =>
      ({ kind: 'upstream', vertexId, outputName: 'out', inferred: field ? makeSchema(field).inferred : { kind: 'object', optional: false, fields: {} } }) as SchemaConfigDTO;

    it('are not a step to undo, and do not end what can be redone', () => {
      const { result } = renderHook(() => useMapperConfig(makeConfig()));
      act(() => result.current.setSource(upstream('v1')));
      act(() => result.current.addMapping(makeMapping({ id: 'm1' })));
      act(() => result.current.undo());
      act(() => result.current.fillSource(upstream('v1', 'late')));
      expect(result.current.canRedo).toBe(true);
      act(() => result.current.redo());
      expect(result.current.draft.source).toEqual(upstream('v1', 'late'));
      act(() => result.current.undo());
      act(() => result.current.undo());
      expect(result.current.draft.source.kind).toBe('sample');
      expect(result.current.canUndo).toBe(false);
    });

    it('stay when an edit from before is undone, and nothing is left to save then', () => {
      const { result } = renderHook(() => useMapperConfig(makeConfig({ source: upstream('v1', 'old') })));
      act(() => result.current.addMapping(makeMapping({ id: 'm1' })));
      act(() => result.current.syncSourceSilently(upstream('v1', 'new')));
      act(() => result.current.undo());
      expect(result.current.draft.source).toEqual(upstream('v1', 'new'));
      expect(result.current.isDirty).toBe(false);
    });
  });
});
