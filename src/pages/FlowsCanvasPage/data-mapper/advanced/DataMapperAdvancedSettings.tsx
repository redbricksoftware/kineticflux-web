import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CancelButton, Select, Textarea } from '@/components/ui';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';

interface Props {
  value: DataMapperConfigDTO;
  onChange: (v: DataMapperConfigDTO) => void;
  onClose: () => void;
  readOnly?: boolean;
}

export function DataMapperAdvancedSettings({ value, onChange, onClose, readOnly = false }: Props) {
  const { t } = useTranslation('canvas');
  // R3 finding #15: surface parse errors on the fallback JSON textarea.
  const [fallbackParseError, setFallbackParseError] = useState<string | null>(null);
  // The text as it is typed: most steps on the way to valid JSON are not valid.
  const [fallbackText, setFallbackText] = useState(() => (value.fallbackPayload === undefined ? '' : JSON.stringify(value.fallbackPayload, null, 2)));
  const set = <K extends keyof DataMapperConfigDTO>(k: K, v: DataMapperConfigDTO[K]) =>
    onChange({ ...value, [k]: v });

  return (
    <aside className="w-72 border-l border-border bg-card-bg p-3 flex flex-col gap-3 overflow-y-auto">
      <div className="flex items-center justify-between">
        <strong className="text-xs">{t('dataMapper.advanced.title')}</strong>
        <CancelButton type="button" onClick={onClose}>{t('dataMapper.advanced.close')}</CancelButton>
      </div>
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-3">
        <Setting label={t('dataMapper.advanced.outputMode.label')} hint={t('dataMapper.advanced.outputMode.hint')}>
          <Select
            value={value.outputMode}
            onChange={e => set('outputMode', e.target.value as 'single' | 'wrapInArray')}
          >
            <option value="single">{t('dataMapper.advanced.outputMode.single')}</option>
            <option value="wrapInArray">{t('dataMapper.advanced.outputMode.wrapInArray')}</option>
          </Select>
        </Setting>

        <Setting label={t('dataMapper.advanced.onError.label')} hint={t('dataMapper.advanced.onError.hint')}>
          <Select
            value={value.errorMode}
            onChange={e => set('errorMode', e.target.value as DataMapperConfigDTO['errorMode'])}
          >
            <option value="fail">{t('dataMapper.advanced.onError.fail')}</option>
            <option value="emitEmpty">{t('dataMapper.advanced.onError.emitEmpty')}</option>
            <option value="fallback">{t('dataMapper.advanced.onError.fallback')}</option>
          </Select>
        </Setting>

        {value.errorMode === 'fallback' && (
          <Setting label={t('dataMapper.advanced.fallback.label')} hint={t('dataMapper.advanced.fallback.hint')}>
            <Textarea
              ref={(field) => field?.setCustomValidity(fallbackParseError ?? '')}
              value={fallbackText}
              onChange={e => {
                setFallbackText(e.target.value);
                try {
                  set('fallbackPayload', JSON.parse(e.target.value || 'null'));
                  setFallbackParseError(null);
                } catch {
                  // R3 finding #15: surface the parse error so the user knows their
                  // JSON is invalid. The config is NOT updated while the input is invalid,
                  // preserving the last valid value. The error clears once parsing succeeds.
                  setFallbackParseError(t('dataMapper.advanced.fallback.parseError'));
                }
              }}
              className={`font-mono h-24${fallbackParseError ? ' border-red-500 ring-1 ring-red-500' : ''}`}
              resizable={false}
              aria-describedby={fallbackParseError ? 'fallback-parse-error' : undefined}
            />
            {fallbackParseError && (
              <p id="fallback-parse-error" role="alert" className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">
                {fallbackParseError}
              </p>
            )}
          </Setting>
        )}

        <Setting label={t('dataMapper.advanced.cacheMode.label')} hint={t('dataMapper.advanced.cacheMode.hint')}>
          <Select
            value={value.cacheMode}
            onChange={e => set('cacheMode', e.target.value as 'always' | 'byHash')}
          >
            <option value="always">{t('dataMapper.advanced.cacheMode.always')}</option>
            <option value="byHash">{t('dataMapper.advanced.cacheMode.byHash')}</option>
          </Select>
        </Setting>
      </fieldset>
    </aside>
  );
}

// WEB-XUX-006: a bare <label> here would be a sibling of an opaque `children`
// control (Select/Textarea), not a matching htmlFor/id pair — Setting doesn't
// know the control's id. Mirrors InputRow.tsx's established pattern: a
// role="group" wrapper with aria-labelledby instead of a <label>.
function Setting({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1">
      <span id={labelId} className="text-[11px] font-medium text-fg">{label}</span>
      {children}
      {hint && <p className="text-[10px] text-muted-fg">{hint}</p>}
    </div>
  );
}
