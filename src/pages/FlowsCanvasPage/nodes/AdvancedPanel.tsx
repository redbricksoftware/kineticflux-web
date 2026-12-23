import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { advancedInputs, isDataMapper } from './advancedInputs';
import { InputRow } from './inputs/InputRow';
import { renderInput } from './inputs/inputRenderer';
import { DataMapperAdvancedSettings } from '../data-mapper/advanced/DataMapperAdvancedSettings';
import { EMPTY_DATA_MAPPER_CONFIG } from '../data-mapper/defaults';
import { isInputActive, withDefaults } from '../canvasHelpers';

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
}


export function AdvancedPanel({ manifest, data, organizationId, errors, onClose, onChange, onNormalize, placeholders, readOnly = false }: Props) {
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

  const advanced = advancedInputs(manifest).filter((i) => isInputActive(i, data, manifest.inputs));

  return (
    <div className="flex flex-col gap-2">
      <div className="text-[10px] text-muted-fg">
        {t('node.additionalConfig', { name: manifest.displayName })}
      </div>
      {advanced.map((input) => (
        <InputRow
          key={input.name}
          label={input.displayName ?? input.name}
          required={'required' in input ? input.required : false}
          info={'info' in input ? (input as { info?: string }).info : undefined}
          error={errors?.get(input.name)}
        >
          {renderInput(input, data[input.name], (v) => onChange(input.name, v), organizationId, {
            nodeData: withDefaults(manifest.inputs, data),
            componentName: manifest.name,
            componentId: manifest.componentId,
            placeholders,
            onNormalize: onNormalize ? (v) => onNormalize(input.name, v) : undefined,
            readOnly,
          })}
        </InputRow>
      ))}
      {advanced.length === 0 && (
        <div className="text-[11px] text-muted-fg italic">{t('node.noAdvancedInputs')}</div>
      )}
    </div>
  );
}
