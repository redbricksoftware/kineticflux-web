import { describe, it, expect } from 'vitest';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type {
  ComponentManifestDTO,
  InputDefinitionDTO,
  OutputDefinitionDTO,
} from '@kineticflux/shared-dto/components/component.dto';
import {
  effectiveSourceTypeForOutput,
  effectiveAcceptsForInputDef,
  profileFromManifest,
  wireTypeSatisfies,
} from './handle-compat';

// WEB-TEST-009: the edge-compatibility accept matrix drives every canvas
// connection-validity decision (which input handles light up as valid drop
// targets for a given output, and the palette's "Compatible with selection"
// filter) but had zero test coverage.

function input(overrides: Partial<InputDefinitionDTO> & Pick<InputDefinitionDTO, 'type'>): InputDefinitionDTO {
  return { name: 'x', displayName: 'X', ...overrides } as InputDefinitionDTO;
}

describe('effectiveSourceTypeForOutput', () => {
  it('returns handleType for a HANDLE output', () => {
    const out: OutputDefinitionDTO = { type: 'HANDLE', name: 'o', displayName: 'O', handleType: 'Tool[]' };
    expect(effectiveSourceTypeForOutput(out)).toBe('Tool[]');
  });

  it('returns the DATA output handleType when set', () => {
    const out: OutputDefinitionDTO = { type: 'DATA', name: 'o', displayName: 'O', handleType: 'string' };
    expect(effectiveSourceTypeForOutput(out)).toBe('string');
  });

  it('defaults DATA outputs to json when handleType is unset', () => {
    const out: OutputDefinitionDTO = { type: 'DATA', name: 'o', displayName: 'O' };
    expect(effectiveSourceTypeForOutput(out)).toBe('json');
  });
});

describe('effectiveAcceptsForInputDef', () => {
  it('HANDLE with array accepts returns it verbatim', () => {
    const inp = input({ type: InputTypeENUM.HANDLE, accepts: ['Tool[]', 'json'] });
    expect(effectiveAcceptsForInputDef(inp)).toEqual(['Tool[]', 'json']);
  });

  it('HANDLE with a single string accepts wraps it in an array', () => {
    const inp = input({ type: InputTypeENUM.HANDLE, accepts: 'ADPConnection' });
    expect(effectiveAcceptsForInputDef(inp)).toEqual(['ADPConnection']);
  });

  it('STRING accepts string/json/number/boolean/RunError', () => {
    expect(effectiveAcceptsForInputDef(input({ type: InputTypeENUM.STRING }))).toEqual([
      'string', 'json', 'number', 'boolean', 'RunError',
    ]);
  });

  it('MULTILINE_STRING accepts the same set as STRING', () => {
    expect(effectiveAcceptsForInputDef(input({ type: InputTypeENUM.MULTILINE_STRING }))).toEqual([
      'string', 'json', 'number', 'boolean', 'RunError',
    ]);
  });

  it('INTEGER accepts number/string', () => {
    expect(effectiveAcceptsForInputDef(input({ type: InputTypeENUM.INTEGER }))).toEqual([
      'number', 'string',
    ]);
  });

  it('BOOLEAN accepts boolean/string', () => {
    expect(effectiveAcceptsForInputDef(input({ type: InputTypeENUM.BOOLEAN }))).toEqual(['boolean', 'string']);
  });

  it('DROPDOWN accepts string/json', () => {
    expect(effectiveAcceptsForInputDef(input({ type: InputTypeENUM.DROPDOWN, options: ['a', 'b'] }))).toEqual([
      'string', 'json',
    ]);
  });

  it('MULTISELECT accepts string/json', () => {
    expect(effectiveAcceptsForInputDef(input({ type: InputTypeENUM.MULTISELECT, options: ['a', 'b'] }))).toEqual([
      'string', 'json',
    ]);
  });

  it('DATA accepts json/string/number/boolean/RunError', () => {
    expect(effectiveAcceptsForInputDef(input({ type: InputTypeENUM.DATA }))).toEqual([
      'json', 'string', 'number', 'boolean', 'RunError',
    ]);
  });

  it.each([
    InputTypeENUM.SECRET,
    InputTypeENUM.SECRET_FILE,
    InputTypeENUM.TABLE,
    InputTypeENUM.TAB,
  ])('%s is not wirable (returns null)', (type) => {
    expect(effectiveAcceptsForInputDef(input({ type, fileTypes: [], tableSchema: [], options: [] } as never))).toBeNull();
  });

  it('CONNECTOR_INSTANCE (unmapped type) falls through to null', () => {
    const inp = input({ type: InputTypeENUM.CONNECTOR_INSTANCE, vendor: 's3' } as never);
    expect(effectiveAcceptsForInputDef(inp)).toBeNull();
  });

  it('noHandle:true overrides an otherwise-wirable type to null', () => {
    const inp = input({ type: InputTypeENUM.STRING, noHandle: true });
    expect(effectiveAcceptsForInputDef(inp)).toBeNull();
  });

  it('noHandle:false does not suppress the normal accepts', () => {
    const inp = input({ type: InputTypeENUM.STRING, noHandle: false });
    expect(effectiveAcceptsForInputDef(inp)).toEqual(['string', 'json', 'number', 'boolean', 'RunError']);
  });
});

describe('profileFromManifest', () => {
  function manifest(inputs: InputDefinitionDTO[], outputs: OutputDefinitionDTO[]): ComponentManifestDTO {
    return {
      componentId: 'x.y',
      vendor: 'x',
      name: 'y',
      displayName: 'Test',
      description: '',
      icon: 'plug',
      category: ComponentCategoryENUM.CONNECTOR,
      kind: ComponentKindENUM.ACTION,
      version: 1,
      changelog: [],
      inputs,
      outputs,
    };
  }

  it('collects wirable output handle types and input accepts', () => {
    const m = manifest(
      [
        input({ type: InputTypeENUM.STRING, name: 'a' }),
        input({ type: InputTypeENUM.HANDLE, name: 'b', accepts: 'Tool[]' }),
        input({ type: InputTypeENUM.SECRET, name: 'c' }),
      ],
      [
        { type: 'HANDLE', name: 'out1', displayName: 'Out1', handleType: 'Tool[]' },
        { type: 'DATA', name: 'out2', displayName: 'Out2' },
      ],
    );
    const profile = profileFromManifest(m);
    expect(profile.outHandleTypes).toEqual(new Set(['Tool[]', 'json']));
    expect(profile.inAccepts).toEqual(
      new Set(['string', 'json', 'number', 'boolean', 'RunError', 'Tool[]']),
    );
  });

  it('excludes non-wirable inputs and outputs from the profile', () => {
    const m = manifest(
      [input({ type: InputTypeENUM.TABLE, tableSchema: [] })],
      [],
    );
    const profile = profileFromManifest(m);
    expect(profile.outHandleTypes.size).toBe(0);
    expect(profile.inAccepts.size).toBe(0);
  });

  it('returns empty sets for a manifest with no inputs/outputs', () => {
    const profile = profileFromManifest(manifest([], []));
    expect(profile.outHandleTypes.size).toBe(0);
    expect(profile.inAccepts.size).toBe(0);
  });
});

describe('wireTypeSatisfies (scalar⊂json, audit W5)', () => {
  it('exact membership passes', () => {
    expect(wireTypeSatisfies('number', ['number', 'string'])).toBe(true);
    expect(wireTypeSatisfies('file', ['file'])).toBe(true);
  });

  it('scalar wire types satisfy a json-accepting input', () => {
    expect(wireTypeSatisfies('number', ['json'])).toBe(true);
    expect(wireTypeSatisfies('boolean', ['json'])).toBe(true);
    expect(wireTypeSatisfies('string', ['json'])).toBe(true);
  });

  it('runtime handle types do NOT satisfy json', () => {
    expect(wireTypeSatisfies('file', ['json'])).toBe(false);
    expect(wireTypeSatisfies('LlmClient', ['json'])).toBe(false);
    expect(wireTypeSatisfies('RunError', ['json'])).toBe(false);
    expect(wireTypeSatisfies('Tool[]', ['json'])).toBe(false);
  });

  it('scalars do not satisfy accepts lists without json', () => {
    expect(wireTypeSatisfies('number', ['boolean'])).toBe(false);
    expect(wireTypeSatisfies('boolean', ['number', 'string'])).toBe(false);
  });
});
