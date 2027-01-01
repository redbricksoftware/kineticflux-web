import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Braces } from 'lucide-react';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { Input, Select } from '@/components/ui';
import { InputRow } from './inputs/InputRow';
import { renderInput } from './inputs/inputRenderer';
import { DecodedPreview } from './inputs/TemplatePickerModal';

export const MAX_DELAY_MS = 900_000;

type DelayUnit = 'seconds' | 'minutes';

interface IncomingEdgeInfo {
  upstreamLabel: string;
  sourceHandle: string;
  upstreamNodeId: string;
}

interface DelayInputFormProps {
  manifest: ComponentManifestDTO;
  data: Record<string, unknown>;
  organizationId: string;
  errors?: ReadonlyMap<string, string>;
  incomingByInput?: Map<string, IncomingEdgeInfo>;
  readOnly?: boolean;
  onChange: (inputName: string, value: unknown) => void;
  onUpstreamSelect?: (upstreamNodeId: string) => void;
  onOpenTemplatePicker?: (inputName: string, caretOffset: number) => void;
  nodeDisplayName?: (nodeId: string) => string;
}

function isoToDatetimeLocal(iso: unknown): string {
  if (typeof iso !== 'string' || !iso.trim()) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function initialUnitFor(durationMs: unknown): DelayUnit {
  if (typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 60_000 && durationMs % 60_000 === 0) {
    return 'minutes';
  }
  return 'seconds';
}

export function DelayInputForm({
  manifest,
  data,
  organizationId,
  errors,
  incomingByInput,
  readOnly = false,
  onChange,
  onUpstreamSelect,
  onOpenTemplatePicker,
  nodeDisplayName,
}: DelayInputFormProps) {
  const { t } = useTranslation('canvas');
  const { t: tPicker } = useTranslation('template-picker');

  const mode: 'duration' | 'until' = data.mode === 'until' ? 'until' : 'duration';
  const rawDurationMs = data.durationMs;
  const [unit, setUnit] = useState<DelayUnit>(() => initialUnitFor(rawDurationMs));

  const unitMs = unit === 'minutes' ? 60_000 : 1_000;
  const durationNumber =
    typeof rawDurationMs === 'number' && Number.isFinite(rawDurationMs)
      ? rawDurationMs / unitMs
      : rawDurationMs === '' || rawDurationMs === null || rawDurationMs === undefined
        ? ''
        : Number(rawDurationMs) / unitMs;

  const durationInputValue =
    durationNumber === '' || Number.isNaN(durationNumber) ? '' : String(durationNumber);

  const durationError =
    errors?.get('durationMs') ??
    (typeof rawDurationMs === 'number' && rawDurationMs < 0
      ? t('delay.error.negative')
      : typeof rawDurationMs === 'number' && rawDurationMs > MAX_DELAY_MS
        ? t('delay.error.maxExceeded')
        : undefined);

  const rawUntil = data.untilIso;
  const untilInputValue = isoToDatetimeLocal(rawUntil);
  const untilError =
    errors?.get('untilIso') ??
    (typeof rawUntil === 'string' && rawUntil.trim() !== '' && Number.isNaN(Date.parse(rawUntil))
      ? t('delay.error.invalidUntil')
      : undefined);

  const durationIncoming = incomingByInput?.get('durationMs');
  const untilIncoming = incomingByInput?.get('untilIso');
  const passthroughInput = manifest.inputs.find((i: InputDefinitionDTO) => i.name === 'passthrough');
  const passthroughIncoming = incomingByInput?.get('passthrough');
  const passthroughValue = data.passthrough;
  const showPassthroughPicker = Boolean(onOpenTemplatePicker && !passthroughIncoming && !readOnly);
  const showPassthroughPreview = showPassthroughPicker && typeof passthroughValue === 'string' && passthroughValue.includes('{{');

  function handleDurationNumberChange(raw: string) {
    if (raw === '') {
      onChange('durationMs', '');
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      onChange('durationMs', raw);
      return;
    }
    onChange('durationMs', Math.round(parsed * unitMs));
  }

  function handleUnitChange(nextUnit: DelayUnit) {
    setUnit(nextUnit);
    if (typeof rawDurationMs === 'number' && Number.isFinite(rawDurationMs)) {
      // Keep the displayed number stable when switching units.
      const prevUnitMs = unit === 'minutes' ? 60_000 : 1_000;
      const nextUnitMs = nextUnit === 'minutes' ? 60_000 : 1_000;
      const displayed = rawDurationMs / prevUnitMs;
      onChange('durationMs', Math.round(displayed * nextUnitMs));
    }
  }

  function handleUntilChange(raw: string) {
    if (!raw) {
      onChange('untilIso', '');
      return;
    }
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      onChange('untilIso', d.toISOString());
    }
  }

  return (
    <div
      data-input-form
      data-testid="delay-input-form"
      className="flex flex-col gap-2 px-2.5 py-2 border-b border-border"
    >
      <div data-input-row data-input-name="mode" className="flex flex-col gap-1">
        <InputRow label={t('delay.mode.label')} required={false} error={errors?.get('mode')}>
          <Select
            aria-label={t('delay.mode.aria')}
            data-testid="delay-mode"
            value={mode}
            disabled={readOnly}
            onChange={(e) => onChange('mode', e.target.value)}
            className="nodrag nowheel"
          >
            <option value="duration">{t('delay.mode.duration')}</option>
            <option value="until">{t('delay.mode.until')}</option>
          </Select>
        </InputRow>
      </div>

      {mode === 'duration' ? (
        <div data-input-row data-input-name="durationMs" className="flex flex-col gap-1">
          <InputRow
            label={t('delay.duration.label')}
            required={false}
            info={t('delay.duration.limitNote')}
            error={durationError}
            connected={
              durationIncoming
                ? {
                    upstreamLabel: durationIncoming.upstreamLabel,
                    sourceHandle: durationIncoming.sourceHandle,
                    onClick: onUpstreamSelect ? () => onUpstreamSelect(durationIncoming.upstreamNodeId) : undefined,
                  }
                : undefined
            }
          >
            <div className="flex items-center gap-1.5">
              <div className="nodrag nowheel w-20 shrink-0">
                <Input
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  aria-label={t('delay.duration.aria')}
                  data-testid="delay-duration-value"
                  value={durationInputValue}
                  disabled={readOnly}
                  invalid={Boolean(durationError)}
                  onChange={(e) => handleDurationNumberChange(e.target.value)}
                />
              </div>
              <Select
                aria-label={t('delay.duration.unitAria')}
                data-testid="delay-duration-unit"
                value={unit}
                disabled={readOnly}
                onChange={(e) => handleUnitChange(e.target.value as DelayUnit)}
                className="nodrag nowheel w-auto min-w-[6.5rem]"
              >
                <option value="seconds">{t('delay.unit.seconds')}</option>
                <option value="minutes">{t('delay.unit.minutes')}</option>
              </Select>
            </div>
          </InputRow>
        </div>
      ) : (
        <div data-input-row data-input-name="untilIso" className="flex flex-col gap-1">
          <InputRow
            label={t('delay.until.label')}
            required={false}
            info={t('delay.until.limitNote')}
            error={untilError}
            connected={
              untilIncoming
                ? {
                    upstreamLabel: untilIncoming.upstreamLabel,
                    sourceHandle: untilIncoming.sourceHandle,
                    onClick: onUpstreamSelect ? () => onUpstreamSelect(untilIncoming.upstreamNodeId) : undefined,
                  }
                : undefined
            }
          >
            <input
              type="datetime-local"
              aria-label={t('delay.until.aria')}
              data-testid="delay-until-input"
              value={untilInputValue}
              disabled={readOnly}
              aria-invalid={Boolean(untilError)}
              onChange={(e) => handleUntilChange(e.target.value)}
              className={[
                'nodrag nowheel w-full rounded-lg border px-2.5 py-1.5 text-sm/6 sm:text-xs/5',
                'bg-transparent text-zinc-950 dark:bg-white/5 dark:text-white dark:scheme-dark',
                'focus:outline-none focus:ring-2 focus:ring-blue-500',
                untilError
                  ? 'border-red-500 dark:border-red-500'
                  : 'border-zinc-950/10 hover:border-zinc-950/20 dark:border-white/10 dark:hover:border-white/20',
                readOnly ? 'cursor-not-allowed opacity-60' : '',
              ].join(' ')}
            />
          </InputRow>
        </div>
      )}

      {passthroughInput && (
        <div data-input-row data-input-name="passthrough">
          <InputRow
            label={passthroughInput.displayName ?? passthroughInput.name}
            required={'required' in passthroughInput ? passthroughInput.required : false}
            info={(passthroughInput as { info?: string }).info}
            error={errors?.get('passthrough')}
            connected={
              passthroughIncoming
                ? {
                    upstreamLabel: passthroughIncoming.upstreamLabel,
                    sourceHandle: passthroughIncoming.sourceHandle,
                    onClick: onUpstreamSelect ? () => onUpstreamSelect(passthroughIncoming.upstreamNodeId) : undefined,
                  }
                : undefined
            }
            templatePickerButton={
              showPassthroughPicker ? (
                <button
                  type="button"
                  title={tPicker('button_tooltip')}
                  aria-label={tPicker('button_tooltip')}
                  onClick={() =>
                    onOpenTemplatePicker?.(
                      'passthrough',
                      typeof passthroughValue === 'string' ? passthroughValue.length : 0,
                    )
                  }
                  className="pointer-events-auto ml-auto rounded p-0.5 text-muted-fg hover:bg-muted hover:text-fg"
                >
                  <Braces size={12} />
                </button>
              ) : undefined
            }
            decodedPreview={
              showPassthroughPreview && nodeDisplayName ? (
                <DecodedPreview literal={passthroughValue as string} nodeDisplayName={nodeDisplayName} />
              ) : undefined
            }
          >
            {renderInput(passthroughInput, passthroughValue, (v) => onChange('passthrough', v), organizationId, {
              nodeData: data,
              componentName: manifest.name,
              componentId: manifest.componentId,
              readOnly,
            })}
          </InputRow>
        </div>
      )}
    </div>
  );
}
