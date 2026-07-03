import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Textarea, Checkbox, Select, Input, PrimaryButton } from '@/components/ui';
import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';

const AI_MODELS = [
  { value: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  { value: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
  { value: 'claude-opus-4-7', label: 'Claude Opus 4.7' },
] as const;

interface AiModeCenterPaneProps {
  ai: AiConfigDTO;
  // R3 finding #20 (W11): `targetSchema` was declared but never read in the
  // component body. Removed to eliminate the dead prop.
  onChange: (ai: AiConfigDTO) => void;
  onRunPreview?: () => void;
  previewResult?: unknown;
  previewLoading?: boolean;
}

export function AiModeCenterPane({
  ai,
  onChange,
  onRunPreview,
  previewResult,
  previewLoading,
}: AiModeCenterPaneProps) {
  const { t } = useTranslation('canvas');
  const modelId = useId();
  const temperatureId = useId();

  const isWholePayload = ai.bindings === 'wholePayload';

  function handleWholePayloadToggle(checked: boolean) {
    onChange({ ...ai, bindings: checked ? 'wholePayload' : [] });
  }

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white dark:bg-zinc-900">
      {/* Scrollable config area */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {/* Prompt */}
        <div className="flex flex-col gap-1.5">
          <Textarea
            value={ai.prompt}
            onChange={(e) => onChange({ ...ai, prompt: e.target.value })}
            placeholder={t('dataMapper.aiPromptPlaceholder')}
            className="min-h-[200px] text-sm"
          />
        </div>

        {/* Whole payload toggle */}
        <div className="flex items-center gap-2">
          <Checkbox
            id="ai-whole-payload"
            checked={isWholePayload}
            onChange={(checked) => handleWholePayloadToggle(checked)}
          />
          <label
            htmlFor="ai-whole-payload"
            className="text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer select-none"
          >
            {t('dataMapper.aiWholePayload')}
          </label>
        </div>

        {/* Model + temperature row */}
        <div className="flex items-end gap-4">
          <div className="flex flex-col gap-1.5 flex-1">
            <label htmlFor={modelId} className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              {t('dataMapper.aiModelLabel')}
            </label>
            <Select
              id={modelId}
              value={ai.model}
              onChange={(e) => onChange({ ...ai, model: e.target.value })}
            >
              {AI_MODELS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-1.5 w-28">
            <label htmlFor={temperatureId} className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              {t('dataMapper.aiTemperatureLabel')}
            </label>
            <Input
              id={temperatureId}
              type="number"
              value={ai.temperature ?? 0.2}
              onChange={(e) => {
                const n = parseFloat(e.target.value);
                // R3 finding #5: NaN-guard — fall back to 0.2 when blank/invalid
                onChange({ ...ai, temperature: Number.isNaN(n) ? 0.2 : n });
              }}
              min={0}
              max={1}
              step={0.05}
            />
          </div>
        </div>
      </div>

      {/* Preview section — pinned at bottom */}
      <div className="border-t border-zinc-200 dark:border-zinc-700 flex flex-col">
        <div className="flex items-center justify-between px-4 py-2">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 uppercase tracking-wide">
            {t('dataMapper.aiMode.previewLabel')}
          </span>
          {onRunPreview && (
            <PrimaryButton
              type="button"
              onClick={onRunPreview}
              disabled={previewLoading}
            >
              {previewLoading ? (
                <>
                  <span className="animate-spin inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full" />
                  {t('dataMapper.aiRunPreview')}
                </>
              ) : (
                t('dataMapper.aiRunPreview')
              )}
            </PrimaryButton>
          )}
        </div>

        <div className="px-4 pb-4 min-h-[80px] max-h-48 overflow-auto">
          {previewResult === undefined || previewResult === null ? (
            <p className="text-sm text-zinc-400 dark:text-zinc-500 italic">
              {t('dataMapper.aiPreviewEmpty')}
            </p>
          ) : (
            <pre className="text-xs text-zinc-800 dark:text-zinc-200 bg-zinc-50 dark:bg-zinc-800 rounded p-3 overflow-auto whitespace-pre-wrap break-all">
              {JSON.stringify(previewResult, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
