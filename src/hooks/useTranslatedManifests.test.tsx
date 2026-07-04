import { describe, it, expect } from 'vitest';
import type { TFunction } from 'i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { translateManifest } from './useTranslatedManifests';

const baseManifest: ComponentManifestDTO = {
  componentId: 'core.filter',
  vendor: 'core',
  name: 'filter',
  displayName: 'Filter',
  description: 'Keep or exclude array items.',
  icon: 'filter',
  category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [
    {
      type: InputTypeENUM.STRING,
      name: 'condition',
      displayName: 'Condition',
      info: 'The predicate expression.',
      required: true,
    },
    {
      type: InputTypeENUM.BOOLEAN,
      name: 'caseSensitive',
      displayName: 'Case Sensitive',
      required: false,
    },
  ],
  outputs: [
    { type: 'DATA' as const, name: 'filtered', displayName: 'Filtered' },
  ],
};

const frenchTranslations: Record<string, string> = {
  'core_filter.displayName': 'Filtrer',
  'core_filter.description': 'Garder ou exclure des éléments.',
  'core_filter.inputs.condition.label': 'Condition (fr)',
  'core_filter.inputs.condition.info': "L'expression du prédicat.",
  'core_filter.outputs.filtered.label': 'Filtrés',
};

function mockT(key: string, opts?: { defaultValue?: string }): string {
  return frenchTranslations[key] ?? opts?.defaultValue ?? key;
}

describe('translateManifest', () => {
  const t = mockT as unknown as TFunction;

  it('translates displayName and description', () => {
    const result = translateManifest(baseManifest, t);
    expect(result.displayName).toBe('Filtrer');
    expect(result.description).toBe('Garder ou exclure des éléments.');
  });

  it('translates input labels and info', () => {
    const result = translateManifest(baseManifest, t);
    expect(result.inputs[0]!.displayName).toBe('Condition (fr)');
    expect((result.inputs[0] as { info?: string } | undefined)?.info).toBe("L'expression du prédicat.");
  });

  it('falls back to English for untranslated inputs', () => {
    const result = translateManifest(baseManifest, t);
    expect(result.inputs[1]!.displayName).toBe('Case Sensitive');
  });

  it('translates output labels', () => {
    const result = translateManifest(baseManifest, t);
    expect(result.outputs[0]!.displayName).toBe('Filtrés');
  });

  it('preserves non-string fields unchanged', () => {
    const result = translateManifest(baseManifest, t);
    expect(result.componentId).toBe('core.filter');
    expect(result.vendor).toBe('core');
    expect(result.category).toBe(ComponentCategoryENUM.LOGIC);
    expect(result.version).toBe(1);
    expect(result.inputs[0]!.type).toBe(InputTypeENUM.STRING);
    expect(result.inputs[0]!.required).toBe(true);
  });

  it('does not translate AI-facing fields', () => {
    const manifest = { ...baseManifest, aiSummary: 'AI summary text', aiSystemPromptNotes: 'AI notes' };
    const result = translateManifest(manifest, t);
    expect(result.aiSummary).toBe('AI summary text');
    expect(result.aiSystemPromptNotes).toBe('AI notes');
  });

  it('handles undefined info gracefully', () => {
    const result = translateManifest(baseManifest, t);
    expect((result.inputs[1] as { info?: string } | undefined)?.info).toBeUndefined();
  });
});
