import { useEffect, useMemo } from 'react';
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

  // web-24-F2: memoize declaredOutputs so the sync effect only re-runs when
  // the serialized value changes, not on every parent render.  This replaces
  // the previous pattern of a raw ?. chain whose reference changed on each
  // render.  The effect now uses a stable JSON key so the JSON.stringify
  // comparison guard prevents unnecessary onChange calls.
  const declaredOutputsJson = useMemo(() => {
    const outputs =
      ((trigger?.data as Record<string, unknown> | undefined)?.__outputs as FlowIoFieldDTO[]) ?? [];
    return { outputs, json: JSON.stringify(outputs) };
  }, [trigger?.data]);

  const declaredOutputs = declaredOutputsJson.outputs;

  // Keep the read-only mirror in sync with the trigger's declared outputs.
  // web-24-F2: include declaredOutputsJson (stable ref via useMemo), data, and
  // onChange in the dep array to satisfy exhaustive-deps.  The JSON.stringify
  // comparison inside the effect prevents the actual onChange call from firing
  // on every render, so adding `data` here does not create a write loop.
  useEffect(() => {
    const current = JSON.stringify(data.__fields ?? []);
    if (current !== declaredOutputsJson.json) {
      onChange('__fields', declaredOutputs);
    }
  }, [declaredOutputsJson, declaredOutputs, data, onChange]);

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
