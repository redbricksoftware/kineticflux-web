import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateTime } from 'luxon';
import { DATE_PRESET_KEYS } from '@kineticflux/shared-dto/template-expressions/date-presets';
import { effectiveFormat, formatDatePreview, type NowFormatState } from './nowExpression';

interface Props {
  state: NowFormatState;
  onChange: (next: NowFormatState) => void;
}

export function NowFormatPane({ state, onChange }: Props) {
  const { t } = useTranslation('template-picker');
  const presetId = useId();
  const patternId = useId();
  const zoneId = useId();
  // Browser clock, captured once per mount — preview only, never authoritative.
  const [previewNow] = useState(() => DateTime.now());

  const format = effectiveFormat(state);
  const preview = format ? formatDatePreview(format, state.zone, previewNow) : '';
  const zoneInvalid = preview === null;

  return (
    <div className="flex-1 flex flex-col gap-3 p-4 overflow-y-auto">
      <div className="flex flex-col gap-1">
        <label htmlFor={presetId} className="text-[10px] font-medium text-muted-fg">
          {t('now_format_label')}
        </label>
        <select
          id={presetId}
          value={state.preset}
          onChange={(e) => onChange({ ...state, preset: e.target.value })}
          className="rounded border border-input bg-card-bg text-fg px-2 py-1 text-[11px] w-full"
        >
          {DATE_PRESET_KEYS.map((key) => (
            <option key={key} value={key}>
              {key} — {formatDatePreview(key, '', previewNow)}
            </option>
          ))}
          <option value="custom">{t('now_custom_option')}</option>
        </select>
      </div>

      {state.preset === 'custom' && (
        <div className="flex flex-col gap-1">
          <label htmlFor={patternId} className="text-[10px] font-medium text-muted-fg">
            {t('now_custom_pattern_label')}
          </label>
          <input
            id={patternId}
            type="text"
            value={state.customPattern}
            onChange={(e) => onChange({ ...state, customPattern: e.target.value })}
            placeholder="yyyy-MM-dd"
            className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] w-full font-mono"
          />
          <a
            href="https://moment.github.io/luxon/#/formatting?id=table-of-tokens"
            target="_blank"
            rel="noreferrer"
            className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            {t('now_token_legend')}
          </a>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor={zoneId} className="text-[10px] font-medium text-muted-fg">
          {t('now_zone_label')}
        </label>
        <input
          id={zoneId}
          type="text"
          value={state.zone}
          onChange={(e) => onChange({ ...state, zone: e.target.value })}
          placeholder="UTC"
          className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] w-full font-mono"
        />
        {zoneInvalid && <span className="text-[10px] text-red-600 dark:text-red-400">{t('now_invalid_zone')}</span>}
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-medium text-muted-fg">{t('now_preview_label')}</span>
        <code className="block rounded border border-input bg-muted px-2 py-1.5 text-[11px] font-mono text-fg min-h-[28px] break-all">
          {zoneInvalid || !format ? <span className="text-muted-fg italic">—</span> : preview}
        </code>
      </div>
    </div>
  );
}
