import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Textarea, Select, Input } from '@/components/ui';
import type { LlmFieldConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';

const LLM_MODELS = [
  { value: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  { value: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
  { value: 'claude-opus-4-7', label: 'Claude Opus 4.7' },
] as const;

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
          {LLM_MODELS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={temperatureId} className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.aiTemperatureLabel')}
        </label>
        <Input
          id={temperatureId}
          type="number"
          value={config.temperature}
          onChange={(e) => {
            const n = parseFloat(e.target.value);
            // R3 finding #5: NaN-guard — fall back to 0.2 when blank/invalid
            onChange({ ...config, temperature: Number.isNaN(n) ? 0.2 : n });
          }}
          min={0}
          max={1}
          step={0.05}
          className="w-24"
        />
      </div>
    </div>
  );
}
