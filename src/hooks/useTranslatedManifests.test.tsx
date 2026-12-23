import { beforeAll, describe, it, expect } from 'vitest';
import { createInstance, type TFunction } from 'i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { readManifests, textsOf, variantKeysOf } from '../../scripts/component-texts.mjs';
import es from '@/i18n/resources/es/components.json';
import fr from '@/i18n/resources/fr/components.json';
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

const french = {
  Filter: 'Filtrer',
  'Keep or exclude array items.': 'Garder ou exclure des éléments.',
  Condition: 'Condition (fr)',
  'The predicate expression.': "L'expression du prédicat.",
  Filtered: 'Filtrés',
  Filtered_shop: 'Filtrées',
  'Use {{key}}: see https://x.example.': 'Utilisez {{key}} : voir https://x.example.',
};

describe('translateManifest', () => {
  let t: TFunction;
  beforeAll(async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'fr', fallbackLng: 'en', resources: { fr: { components: french }, en: { components: {} } } });
    t = i18n.getFixedT('fr', 'components');
  });

  it('translates displayName and description', () => {
    const result = translateManifest(baseManifest, t);
    expect(result.displayName).toBe('Filtrer');
    expect(result.description).toBe('Garder ou exclure des éléments.');
  });

  it('uses the word that the vendor means, where one English word has two meanings (web-916-04)', () => {
    expect(translateManifest({ ...baseManifest, vendor: 'shop' }, t)).toMatchObject({ displayName: 'Filtrer', outputs: [{ displayName: 'Filtrées' }] });
  });

  it.each([
    ['es', 'onelogin', 'Title', 'Cargo'],
    ['es', 'salesloft', 'Title', 'Cargo'],
    ['es', 'notion', 'Title', 'Título'],
    ['es', 'sentry', 'Issue ID', 'ID del problema'],
    ['es', 'github', 'Issue ID', 'ID del issue'],
    ['es', 'jira', 'Issue ID', 'ID de la incidencia'],
    ['fr', 'onelogin', 'Title', 'Poste'],
    ['fr', 'salesloft', 'Title', 'Poste'],
    ['fr', 'sentry', 'Issue ID', 'ID du problème'],
    ['fr', 'github', 'Issue ID', "ID de l'issue"],
    ['fr', 'jira', 'Issue ID', 'ID du ticket'],
  ])('in %s, %s says "%s" as its other texts do (web-920-04)', async (lng, vendor, text, translated) => {
    const i18n = createInstance();
    await i18n.init({ lng, resources: { es: { components: es }, fr: { components: fr } }, keySeparator: false, nsSeparator: false });
    expect(translateManifest({ ...baseManifest, vendor, displayName: text }, i18n.getFixedT(lng, 'components'))).toMatchObject({ outputs: [{}], displayName: translated });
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

  it('shows the English text when it is no longer the one that was translated (web-014-01)', () => {
    expect(translateManifest({ ...baseManifest, description: 'Keep or exclude array items. Needs a list.' }, t).description).toBe('Keep or exclude array items. Needs a list.');
  });

  it('keeps braces, dots and colons as they are, translated or not', () => {
    const texts = ['Use {{key}}: see https://x.example.', 'Partials: {{> name}}. $t(x)'];
    const [one, other] = texts.map((description) => translateManifest({ ...baseManifest, description }, t).description);
    expect(one).toBe('Utilisez {{key}} : voir https://x.example.');
    expect(other).toBe('Partials: {{> name}}. $t(x)');
  });

  it('asks for exactly the texts that are collected for translation (web-014-07)', () => {
    const manifest = { ...baseManifest, inputs: [...baseManifest.inputs, { ...baseManifest.inputs[1]!, name: 'x', description: 'A description.' }] } as ComponentManifestDTO;
    const asked = new Set<string>();
    translateManifest(manifest, ((text: string) => asked.add(text) && text) as unknown as TFunction);
    expect([...asked].sort()).toEqual(textsOf([manifest]).sort());
  });
});

describe('the texts of the generated manifests', () => {
  it('knows the variants of a text, and refuses one that no component has', () => {
    const manifests = [{ vendor: 'a', displayName: 'Order' }, { vendor: 'b', displayName: 'Topic' }];
    expect(variantKeysOf({ Order: ['a'], Topic: ['b'] }, manifests)).toEqual(['Order_a', 'Topic_b']);
    expect(() => variantKeysOf({ Order: ['b'] }, manifests)).toThrow('"Order" is no text of b');
  });

  it('are read as the runner writes them', () => {
    const manifests = [{ displayName: 'A "quoted" \\ text', outputs: [{ displayName: 'Out' }, { displayName: '' }] }];
    expect(textsOf(readManifests(`// x = "y"\nexport const MANIFESTS_RAW: string = ${JSON.stringify(JSON.stringify(manifests))};\n`))).toEqual(['A "quoted" \\ text', 'Out']);
  });
});
