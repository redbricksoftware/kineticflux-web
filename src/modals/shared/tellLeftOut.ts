import type { TFunction } from 'i18next';
import type { BlankedFieldDTO } from '@/api/templates/types';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { stepNames } from '@/lib/stepNames';
import { useAlertStore } from '@/stores/alertStore';

type Step = { id: string; data?: unknown };

/**
 * Names the fields that svc left out of a saved template although the maker had not
 * asked for it: credentials, and what is hidden from the maker. An older svc does not say.
 */
export function tellLeftOut(saved: unknown, asked: readonly BlankedFieldDTO[], steps: readonly Step[], manifests: ReadonlyMap<string, ComponentManifestDTO>, t: TFunction): void {
  const all = (saved as { blankedFields?: BlankedFieldDTO[] } | null | undefined)?.blankedFields;
  const leftOut = (Array.isArray(all) ? all : []).filter((f) => !asked.some((a) => a.nodeId === f.nodeId && a.fieldName === f.fieldName));
  if (leftOut.length === 0) return;
  const nameOf = stepNames(steps, [...manifests.values()]);
  const labelOf = ({ nodeId, fieldName }: BlankedFieldDTO) => {
    const componentId = (steps.find((s) => s.id === nodeId)?.data as { componentId?: string } | undefined)?.componentId;
    return manifests.get(componentId ?? '')?.inputs.find((i) => i.name === fieldName)?.displayName ?? fieldName;
  };
  const fieldsOf = new Map<string, string[]>();
  for (const f of leftOut) fieldsOf.set(f.nodeId, [...(fieldsOf.get(f.nodeId) ?? []), labelOf(f)]);
  useAlertStore.getState().push({
    variant: 'warning',
    title: t('saveAsTemplate.leftOut', { ns: 'flows' }),
    description: [...fieldsOf].map(([nodeId, fields]) => `${nameOf(nodeId)}: ${fields.join(', ')}`).join('; '),
  });
}
