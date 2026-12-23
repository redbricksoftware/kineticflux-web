import { describe, it, expect } from 'vitest';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { computeMissingRequiredInputs } from './nodeCompleteness';

const manifest: ComponentManifestDTO = {
  componentId: 'test.thing', vendor: 'test', name: 'thing', displayName: 'Thing',
  description: '', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'a', displayName: 'A', required: true },
    { type: InputTypeENUM.STRING, name: 'b', displayName: 'B', required: true },
    { type: InputTypeENUM.STRING, name: 'optional', displayName: 'Opt' },
    { type: InputTypeENUM.SECRET, name: 'apiKey', displayName: 'API Key', required: true },
    { type: InputTypeENUM.HANDLE, name: 'wire', displayName: 'Wire', accepts: 'X', required: true },
  ],
  outputs: [],
};

describe('computeMissingRequiredInputs', () => {
  it('returns required inputs that are undefined', () => {
    expect(computeMissingRequiredInputs(manifest, { componentId: 'test.thing' })).toEqual([
      { name: 'a', displayName: 'A' },
      { name: 'b', displayName: 'B' },
    ]);
  });

  it('returns required inputs that are the empty string', () => {
    expect(computeMissingRequiredInputs(manifest, { componentId: 'test.thing', a: '', b: 'ok' })).toEqual([
      { name: 'a', displayName: 'A' },
    ]);
  });

  it('returns empty when all required non-secret non-handle inputs have values', () => {
    expect(computeMissingRequiredInputs(manifest, { componentId: 'test.thing', a: '1', b: '2' })).toEqual([]);
  });

  it('does NOT include SECRET / SECRET_FILE inputs (server exempts them)', () => {
    // apiKey is required + SECRET — must be filtered out
    expect(computeMissingRequiredInputs(manifest, { componentId: 'test.thing', a: '1', b: '2' })).toEqual([]);
  });

  it('does NOT include HANDLE inputs (filled via edge wiring)', () => {
    // `wire` is required + HANDLE — must be filtered out
    expect(computeMissingRequiredInputs(manifest, { componentId: 'test.thing', a: '1', b: '2' })).toEqual([]);
  });

  it('does NOT include an input that an edge supplies: publishing accepts it empty (svc-058-03, svc-059-02)', () => {
    expect(computeMissingRequiredInputs(manifest, { componentId: 'test.thing', b: '' }, new Set(['a']))).toEqual([
      { name: 'b', displayName: 'B' },
    ]);
  });

  it('falls back to name when displayName is missing', () => {
    const bare: ComponentManifestDTO = {
      ...manifest,
      inputs: [{ type: InputTypeENUM.STRING, name: 'noDisplay', required: true } as ComponentManifestDTO['inputs'][number]],
    };
    expect(computeMissingRequiredInputs(bare, { componentId: 'test.thing' })).toEqual([
      { name: 'noDisplay', displayName: 'noDisplay' },
    ]);
  });

  it('skips inactive inputs (activeWhen does not match)', () => {
    const gated: ComponentManifestDTO = {
      ...manifest,
      inputs: [
        { type: InputTypeENUM.STRING, name: 'always', displayName: 'Always', required: true },
        { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'cred_a', displayName: 'Cred A', required: true, vendor: 'a', activeWhen: { provider: 'a' } } as ComponentManifestDTO['inputs'][number],
        { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'cred_b', displayName: 'Cred B', required: true, vendor: 'b', activeWhen: { provider: 'b' } } as ComponentManifestDTO['inputs'][number],
      ],
    };
    // provider=a → only cred_a is active, cred_b is skipped
    expect(computeMissingRequiredInputs(gated, { provider: 'a' })).toEqual([
      { name: 'always', displayName: 'Always' },
      { name: 'cred_a', displayName: 'Cred A' },
    ]);
  });

  it('asks for what the default of a choice needs (svc-927-01)', () => {
    const gated = { ...manifest, inputs: [
      { type: InputTypeENUM.DROPDOWN, name: 'provider', displayName: 'Provider', options: ['openai', 'cohere'], value: 'openai' },
      { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'openai', displayName: 'OpenAI', required: true, activeWhen: { provider: 'openai' } },
      { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'cohere', displayName: 'Cohere', required: true, activeWhen: { provider: 'cohere' } },
    ] } as unknown as ComponentManifestDTO;
    expect(computeMissingRequiredInputs(gated, {}).map((i) => i.name)).toEqual(['openai']);
    expect(computeMissingRequiredInputs(gated, { provider: 'cohere' }).map((i) => i.name)).toEqual(['cohere']);
    // An edge decides it at run time, so svc asks for neither (svc-940-01).
    expect(computeMissingRequiredInputs(gated, {}, new Set(['provider']))).toEqual([]);
  });
});
