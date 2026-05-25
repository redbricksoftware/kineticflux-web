import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type {
  ComponentManifestDTO,
  InputDefinitionDTO,
  OutputDefinitionDTO,
} from '@kineticflux/shared-dto/dist/components/component.dto';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useComponentManifests } from './useComponentManifests';

export function translateManifest(manifest: ComponentManifestDTO, t: TFunction): ComponentManifestDTO {
  const prefix = manifest.componentId.replace(/\./g, '_');
  return {
    ...manifest,
    displayName: t(`${prefix}.displayName`, { defaultValue: manifest.displayName }),
    description: t(`${prefix}.description`, { defaultValue: manifest.description }),
    inputs: manifest.inputs.map((inp): InputDefinitionDTO => {
      const translated = {
        ...inp,
        displayName: t(`${prefix}.inputs.${inp.name}.label`, { defaultValue: inp.displayName }),
      };
      if ('info' in inp && inp.info) {
        (translated as { info?: string }).info = t(`${prefix}.inputs.${inp.name}.info`, { defaultValue: inp.info });
      }
      if ('description' in inp && (inp as { description?: string }).description) {
        (translated as { description?: string }).description = t(
          `${prefix}.inputs.${inp.name}.description`,
          { defaultValue: (inp as { description?: string }).description },
        );
      }
      return translated;
    }),
    outputs: manifest.outputs.map((out): OutputDefinitionDTO => ({
      ...out,
      displayName: t(`${prefix}.outputs.${out.name}.label`, { defaultValue: out.displayName }),
    })),
  };
}

export function useTranslatedManifest(componentId: string): ComponentManifestDTO | undefined {
  const { t } = useTranslation('components');
  const orgId = useActiveOrgId() ?? '';
  const { data } = useComponentManifests(orgId);
  return useMemo(() => {
    const raw = data?.find((m) => m.componentId === componentId);
    return raw ? translateManifest(raw, t) : undefined;
  }, [data, componentId, t]);
}

export function useTranslatedManifests(): Map<string, ComponentManifestDTO> {
  const { t } = useTranslation('components');
  const orgId = useActiveOrgId() ?? '';
  const { data } = useComponentManifests(orgId);
  return useMemo(() => {
    const map = new Map<string, ComponentManifestDTO>();
    if (data) {
      for (const m of data) map.set(m.componentId, translateManifest(m, t));
    }
    return map;
  }, [data, t]);
}
