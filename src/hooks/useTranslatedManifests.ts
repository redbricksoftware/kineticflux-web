import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type {
  ComponentManifestDTO,
  InputDefinitionDTO,
  OutputDefinitionDTO,
} from '@kineticflux/shared-dto/components/component.dto';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useComponentManifests } from './useComponentManifests';

/**
 * The text of a manifest in the language of the user. The runner's English text is the
 * key: when it changes, its old translation is no longer found, and the right English
 * is shown instead of instructions that are out of date (web-014-01). The list of the
 * texts and their translations is kept by `npm run i18n:components`.
 *
 * A short text can mean one thing for one vendor and another for the next (the "Job ID" of
 * BigQuery is no position in a company). component-text-variants.json names those vendors;
 * their translation has the vendor after the text: `Job ID_bigquery`.
 */
function translate(text: string, vendor: string, t: TFunction): string {
  // A text has dots and colons, and `{{ }}` in it is meant for the person who reads it.
  return text && t(text, { context: vendor, defaultValue: text, keySeparator: false, nsSeparator: false, skipInterpolation: true });
}

/** Translates only `displayName` — cheap to call per-manifest without touching
 * inputs/outputs. Use over `translateManifest` when a caller (e.g. an icon
 * strip tooltip) needs a label for a handful of manifests, not the full
 * translated shape for every manifest in the catalog (see FlowRow.tsx). */
export function translateManifestDisplayName(manifest: ComponentManifestDTO, t: TFunction): string {
  return translate(manifest.displayName, manifest.vendor, t);
}

export function translateManifest(manifest: ComponentManifestDTO, t: TFunction): ComponentManifestDTO {
  return {
    ...manifest,
    displayName: translate(manifest.displayName, manifest.vendor, t),
    description: translate(manifest.description, manifest.vendor, t),
    inputs: manifest.inputs.map((inp): InputDefinitionDTO => {
      const translated = { ...inp, displayName: translate(inp.displayName, manifest.vendor, t) };
      for (const help of ['info', 'description'] as const) {
        const text = (inp as { info?: string; description?: string })[help];
        if (text) (translated as { info?: string; description?: string })[help] = translate(text, manifest.vendor, t);
      }
      return translated;
    }),
    outputs: manifest.outputs.map((out): OutputDefinitionDTO => ({ ...out, displayName: translate(out.displayName, manifest.vendor, t) })),
  };
}

const TRANSLATED_CATALOG_CACHE = new WeakMap<
  ComponentManifestDTO[],
  Map<string, Map<string, ComponentManifestDTO>>
>();

function getTranslatedCatalog(
  data: ComponentManifestDTO[],
  language: string,
  t: TFunction,
): Map<string, ComponentManifestDTO> {
  let byLang = TRANSLATED_CATALOG_CACHE.get(data);
  if (!byLang) {
    byLang = new Map();
    TRANSLATED_CATALOG_CACHE.set(data, byLang);
  }
  let cached = byLang.get(language);
  if (!cached) {
    cached = new Map();
    for (const m of data) cached.set(m.componentId, translateManifest(m, t));
    byLang.set(language, cached);
  }
  return cached;
}

export function useTranslatedManifest(componentId: string): ComponentManifestDTO | undefined {
  const { t, i18n } = useTranslation('components');
  const orgId = useActiveOrgId() ?? '';
  const { data } = useComponentManifests(orgId);
  return useMemo(() => {
    if (!data) return undefined;
    return getTranslatedCatalog(data, i18n.language, t).get(componentId);
  }, [data, componentId, i18n.language, t]);
}

export function useTranslatedManifests(enabled = true): Map<string, ComponentManifestDTO> {
  const { t, i18n } = useTranslation('components');
  const orgId = useActiveOrgId() ?? '';
  const { data } = useComponentManifests(enabled ? orgId : '');
  return useMemo(() => {
    if (!data) return new Map<string, ComponentManifestDTO>();
    return getTranslatedCatalog(data, i18n.language, t);
  }, [data, i18n.language, t]);
}
