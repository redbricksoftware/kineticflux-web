import { useTranslation } from 'react-i18next';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import { FlowIoFieldsEditor } from '../components/FlowIoFieldsEditor';

interface Props {
  data: Record<string, unknown>;
  onChange: (inputName: string, value: unknown) => void;
}

export function FlowInputTriggerConfigPanel({ data, onChange }: Props) {
  const { t } = useTranslation('flow-io');
  const inputs = (data.__inputs as FlowIoFieldDTO[]) ?? [];
  const outputs = (data.__outputs as FlowIoFieldDTO[]) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-fg">{t('inputs.label')}</span>
        <FlowIoFieldsEditor fields={inputs} onChange={(f) => onChange('__inputs', f)} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-fg">{t('outputs.label')}</span>
        <FlowIoFieldsEditor fields={outputs} onChange={(f) => onChange('__outputs', f)} />
      </div>
    </div>
  );
}
