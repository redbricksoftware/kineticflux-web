import { useTranslation } from 'react-i18next';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import type { MovedFields } from '../flowInterfaceEdges';
import { FlowIoFieldsEditor } from '../components/FlowIoFieldsEditor';

interface Props {
  data: Record<string, unknown>;
  /** `moved`: the fields whose edges go to another handle now, or to none. */
  onChange: (inputName: string, value: unknown, moved?: MovedFields) => void;
  /**
   * When true, disables the FlowIoFieldsEditor controls so the flow interface
   * can't be mutated (which would also dirty the canvas) under
   * no-FLOW_EDIT / flow-locked / support-view conditions. (nodeeditorpa-1-1)
   */
  readOnly?: boolean;
}

export function FlowInputTriggerConfigPanel({ data, onChange, readOnly = false }: Props) {
  const { t } = useTranslation('flow-io');
  const inputs = (data.__inputs as FlowIoFieldDTO[]) ?? [];
  const outputs = (data.__outputs as FlowIoFieldDTO[]) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-fg">{t('inputs.label')}</span>
        <FlowIoFieldsEditor fields={inputs} onChange={(f, moved) => onChange('__inputs', f, moved)} readOnly={readOnly} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-fg">{t('outputs.label')}</span>
        <FlowIoFieldsEditor fields={outputs} onChange={(f, moved) => onChange('__outputs', f, moved)} readOnly={readOnly} />
      </div>
    </div>
  );
}
