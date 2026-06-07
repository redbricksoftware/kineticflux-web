import { useEffect } from 'react';
import { useNodes } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';

interface Props {
  data: Record<string, unknown>;
  onChange: (inputName: string, value: unknown) => void;
}

export function FlowReturnConfigPanel({ data, onChange }: Props) {
  const { t } = useTranslation('flow-io');
  const nodes = useNodes();
  const trigger = nodes.find(
    (n) => (n.data as Record<string, unknown>)?.componentId === 'generic.flow_input_trigger',
  );
  const declaredOutputs =
    ((trigger?.data as Record<string, unknown> | undefined)?.__outputs as FlowIoFieldDTO[]) ?? [];

  // Keep the read-only mirror in sync with the trigger's declared outputs.
  useEffect(() => {
    const current = JSON.stringify(data.__fields ?? []);
    if (current !== JSON.stringify(declaredOutputs)) {
      onChange('__fields', declaredOutputs);
    }
  }, [declaredOutputs]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs italic text-muted-fg">{t('return.help')}</p>
      <ul>
        {declaredOutputs.map((f) => (
          <li key={f.name} className="text-sm text-fg">
            {f.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
