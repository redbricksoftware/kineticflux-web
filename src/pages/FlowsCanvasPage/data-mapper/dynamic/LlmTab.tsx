import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Textarea, Select, Input } from '@/components/ui';
import type { LlmFieldConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { withTemperature } from '../defaults.js';
import { LlmModelOptions } from '../LlmModelOptions.js';

interface LlmTabProps {
  config: LlmFieldConfigDTO;
  onChange: (config: LlmFieldConfigDTO) => void;
}

export function LlmTab({ config, onChange }: LlmTabProps) {
  const { t } = useTranslation('canvas');
  const promptId = useId();
  const modelId = useId();
  const temperatureId = useId();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        {/* R3 finding #16: build label from a proper t() key */}
        <label htmlFor={promptId} className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.llmTab.promptLabel')}
        </label>
        <Textarea
          id={promptId}
          value={config.prompt}
          onChange={(e) => onChange({ ...config, prompt: e.target.value })}
          rows={4}
          placeholder={t('dataMapper.aiPromptPlaceholder')}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={modelId} className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.aiModelLabel')}
        </label>
        <Select
          id={modelId}
          value={config.model}
          onChange={(e) => onChange({ ...config, model: e.target.value })}
        >
          <LlmModelOptions current={config.model} />
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={temperatureId} className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.aiTemperatureLabel')}
        </label>
        <Input
          id={temperatureId}
          type="number"
          value={config.temperature ?? ''}
          onChange={(e) => onChange(withTemperature(config, e.target.value))}
          min={0}
          max={1}
          step={0.05}
          className="w-24"
        />
      </div>
    </div>
  );
}
