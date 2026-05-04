import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { X } from 'lucide-react';
import { InputRow } from './inputs/InputRow';
import { renderInput } from './inputs/inputRenderer';
import { DataMapperAdvancedSettings } from '../data-mapper/advanced/DataMapperAdvancedSettings';

interface Props {
  manifest: ComponentManifestDTO;
  data: Record<string, unknown>;
  organizationId: string;
  errors?: ReadonlyMap<string, string>;
  onClose: () => void;
  onChange: (inputName: string, value: unknown) => void;
}

export function AdvancedPanel({ manifest, data, organizationId, errors, onClose, onChange }: Props) {
  if (manifest.name === 'data-mapper') {
    const config = (data['config'] ?? null) as DataMapperConfigDTO | null;
    if (config) {
      return (
        <DataMapperAdvancedSettings
          value={config}
          onChange={(v) => onChange('config', v)}
          onClose={onClose}
        />
      );
    }
    // Fall through to default rendering when config is not yet populated.
  }

  const advanced = manifest.inputs.filter(
    (i) => i.type !== InputTypeENUM.HANDLE && 'advanced' in i && i.advanced === true,
  );
  return (
    <aside className="w-72 border-l border-zinc-200 bg-white p-3 flex flex-col gap-2 overflow-y-auto">
      <div className="flex items-center justify-between">
        <strong className="text-xs">Advanced</strong>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close advanced panel"
          className="text-zinc-500 hover:text-zinc-900"
        >
          <X size={14} />
        </button>
      </div>
      <div className="text-[10px] text-zinc-500 -mt-1">
        {manifest.displayName} — additional configuration
      </div>
      {advanced.map((input) => (
        <InputRow
          key={input.name}
          label={input.displayName ?? input.name}
          required={'required' in input ? input.required : false}
          info={'info' in input ? (input as { info?: string }).info : undefined}
          error={errors?.get(input.name)}
        >
          {renderInput(input, data[input.name], (v) => onChange(input.name, v), organizationId)}
        </InputRow>
      ))}
      {advanced.length === 0 && (
        <div className="text-[11px] text-zinc-500">No advanced inputs.</div>
      )}
    </aside>
  );
}
