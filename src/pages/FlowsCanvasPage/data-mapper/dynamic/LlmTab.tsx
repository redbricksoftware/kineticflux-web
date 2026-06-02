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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.aiPromptPlaceholder').split('...')[0]}
        </label>
        <Textarea
          value={config.prompt}
          onChange={(e) => onChange({ ...config, prompt: e.target.value })}
          rows={4}
          placeholder={t('dataMapper.aiPromptPlaceholder')}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.aiModelLabel')}
        </label>
        <Select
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
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.aiTemperatureLabel')}
        </label>
        <Input
          type="number"
          value={config.temperature}
          onChange={(e) => onChange({ ...config, temperature: parseFloat(e.target.value) })}
          min={0}
          max={1}
          step={0.05}
          className="w-24"
        />
      </div>
    </div>
  );
}
