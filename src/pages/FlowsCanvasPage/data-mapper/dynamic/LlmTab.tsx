import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Textarea, Input } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import type { LlmFieldConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { withTemperature } from '../defaults.js';
import { bindingsOf } from '../dmUtils.js';
import { FieldChips } from './FieldChips.js';

interface LlmTabProps {
  config: LlmFieldConfigDTO;
  sourceSchema: SchemaTreeDTO;
  onChange: (config: LlmFieldConfigDTO) => void;
}

export function LlmTab({ config, sourceSchema, onChange }: LlmTabProps) {
  const { t } = useTranslation('canvas');
  const promptId = useId();
  const temperatureId = useId();
  // The model is that of the connected step. One saved here before made the run fail.
  const setPrompt = (prompt: string) => onChange({ ...config, prompt, bindings: bindingsOf(prompt), model: '' });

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
          onChange={(e) => setPrompt(e.target.value)}
          onBlur={() => {
            // A run looks for the path without spaces around it.
            const tidy = config.prompt.replace(/\{\{\s*([^}]+?)\s*\}\}/g, '{{$1}}');
            if (tidy !== config.prompt) setPrompt(tidy);
          }}
          rows={4}
          placeholder={t('dataMapper.aiPromptPlaceholder')}
        />
        <FieldChips sourceSchema={sourceSchema} onInsert={(path) => setPrompt(`${config.prompt}{{${path}}}`)} />
      </div>

      <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('dataMapper.aiModelNote')}</p>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={temperatureId} className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t('dataMapper.aiTemperatureLabel')}
        </label>
        <Input
          id={temperatureId}
          type="number"
          value={config.temperature ?? ''}
          onChange={(e) => onChange(withTemperature({ ...config, model: '' }, e.target.value))}
          min={0}
          max={1}
          step={0.05}
          className="w-24"
        />
      </div>
    </div>
  );
}
