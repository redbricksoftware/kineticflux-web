import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { advancedInputs, isDataMapper } from './advancedInputs';
import { unevenIntervalOf } from './unevenInterval';
import { invalidUrlOf } from '../preRunValidation';
import { InputRow } from './inputs/InputRow';
import { renderInput } from './inputs/inputRenderer';
import { DataMapperAdvancedSettings } from '../data-mapper/advanced/DataMapperAdvancedSettings';
import { EMPTY_DATA_MAPPER_CONFIG } from '../data-mapper/defaults';
import { mayBecomeActive, openConditionsOf, withDefaults } from '../canvasHelpers';

interface Props {
  manifest: ComponentManifestDTO;
  data: Record<string, unknown>;
  organizationId: string;
  errors?: ReadonlyMap<string, string>;
  onClose: () => void;
  onChange: (inputName: string, value: unknown) => void;
  /**
   * Called instead of `onChange` when a DROPDOWN input auto-corrects its value.
   * See `NodeInputForm` and `DropdownInput` for the full rationale.
   */
  onNormalize?: (inputName: string, value: unknown) => void;
  /** Same shape as the Config tab — needed for readOnly fields that template
   *  {{backendUrl}} / {{flowId}} / {{triggerId}} (e.g. the Webhook trigger's
   *  Advanced cURL example). Without this, the substitution branch in
   *  inputRenderer no-ops and users see the raw braces. */
  placeholders?: { backendUrl?: string; flowId?: string; triggerId?: string };
  readOnly?: boolean;
  /** The inputs that an edge supplies. */
  wired?: { has(name: string): boolean };
}

const NONE: ReadonlySet<string> = new Set();


export function AdvancedPanel({ manifest, data, organizationId, errors, onClose, onChange, onNormalize, placeholders, readOnly = false, wired = NONE }: Props) {
  const { t } = useTranslation('canvas');
  if (isDataMapper(manifest)) {
    return (
      <DataMapperAdvancedSettings
        value={(data['config'] as DataMapperConfigDTO | undefined) ?? structuredClone(EMPTY_DATA_MAPPER_CONFIG)}
        onChange={(v) => onChange('config', v)}
        onClose={onClose}
        readOnly={readOnly}
      />
    );
  }

  const advanced = advancedInputs(manifest).filter((i) => mayBecomeActive(i, data, manifest.inputs, wired));
  const isSchedule = manifest.componentId === 'generic.schedule_trigger';
  const uneven = isSchedule ? unevenIntervalOf(withDefaults(manifest.inputs, data)) : undefined;

  const scheduleOptionLabels = (inputName: string): Readonly<Record<string, string>> | undefined => {
    if (!isSchedule) return undefined;
    if (inputName === 'overlapPolicy') {
      return {
        SKIP: t('schedule.option.overlapPolicy.SKIP'),
        ALLOW: t('schedule.option.overlapPolicy.ALLOW'),
      };
    }
    if (inputName === 'priorityTier') {
      return {
        DEFAULT: t('schedule.option.priorityTier.DEFAULT'),
        HIGH: t('schedule.option.priorityTier.HIGH'),
        LOW: t('schedule.option.priorityTier.LOW'),
      };
    }
    return undefined;
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="text-[10px] text-muted-fg">
        {t('node.additionalConfig', { name: manifest.displayName })}
      </div>
      {advanced.map((input) => {
        const invalidUrl = !wired.has(input.name) ? invalidUrlOf(input, data[input.name]) : undefined;
        return (
        <InputRow
          key={input.name}
          label={input.displayName ?? input.name}
          required={'required' in input ? input.required : false}
          info={'info' in input ? (input as { info?: string }).info : undefined}
          error={errors?.get(input.name)}
          onlyFor={openConditionsOf(input, manifest.inputs, wired)}
          warning={
            (invalidUrl && t('input.invalidUrl')) ??
            (input.name === 'interval' && uneven ? t(`input.unevenInterval.${uneven.unit}`, uneven) : undefined)
          }
        >
          {renderInput(input, data[input.name], (v) => onChange(input.name, v), organizationId, {
            nodeData: withDefaults(manifest.inputs, data),
            componentName: manifest.name,
            componentId: manifest.componentId,
            placeholders,
            unsavedTriggerPlaceholder: t('input.webhookUrl.unsavedPlaceholder'),
            unsavedTriggerIdToken: t('input.webhookCurl.unsavedTriggerId'),
            onNormalize: onNormalize ? (v) => onNormalize(input.name, v) : undefined,
            readOnly,
            optionLabels: scheduleOptionLabels(input.name),
          })}
        </InputRow>
        );
      })}
      {advanced.length === 0 && (
        <div className="text-[11px] text-muted-fg italic">{t('node.noAdvancedInputs')}</div>
      )}
    </div>
  );
}
