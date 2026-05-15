import { useTranslation } from 'react-i18next';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';

interface Props {
  value: DataMapperConfigDTO;
  onChange: (v: DataMapperConfigDTO) => void;
  onClose: () => void;
}

export function DataMapperAdvancedSettings({ value, onChange, onClose }: Props) {
  const set = <K extends keyof DataMapperConfigDTO>(k: K, v: DataMapperConfigDTO[K]) =>
    onChange({ ...value, [k]: v });

  return (
    <aside className="w-72 border-l border-zinc-200 bg-white p-3 flex flex-col gap-3 overflow-y-auto">
      <div className="flex items-center justify-between">
        <strong className="text-xs">Advanced — Data Mapper</strong>
        <button type="button" onClick={onClose} className="text-zinc-500 hover:text-zinc-900 text-[11px]">Close</button>
      </div>

      <Setting label="Output mode" hint="Wrap the result in a 1-element array — useful when feeding into a downstream component that expects an array.">
        <select
          value={value.outputMode}
          onChange={e => set('outputMode', e.target.value as 'single' | 'wrapInArray')}
          className="w-full text-xs border border-zinc-300 rounded px-2 py-1"
        >
          <option value="single">Single object</option>
          <option value="wrapInArray">Wrap in array</option>
        </select>
      </Setting>

      <Setting label="On error" hint="When a mapping fails (transform throws, schema mismatch, etc.).">
        <select
          value={value.errorMode}
          onChange={e => set('errorMode', e.target.value as DataMapperConfigDTO['errorMode'])}
          className="w-full text-xs border border-zinc-300 rounded px-2 py-1"
        >
          <option value="fail">Fail the run</option>
          <option value="emitEmpty">Emit null for the failed field</option>
          <option value="fallback">Use the fallback payload below</option>
        </select>
      </Setting>

      {value.errorMode === 'fallback' && (
        <Setting label="Fallback payload" hint="Used when On Error = fallback. Must be valid JSON.">
          <textarea
            value={value.fallbackPayload === undefined ? '' : JSON.stringify(value.fallbackPayload, null, 2)}
            onChange={e => {
              try { set('fallbackPayload', JSON.parse(e.target.value || 'null')); }
              catch { /* keep typing */ }
            }}
            className="w-full text-[11px] font-mono border border-zinc-300 rounded px-2 py-1 h-24"
          />
        </Setting>
      )}

      <Setting label="Cache mode" hint="byHash caches outputs keyed by hash(input + config) — useful for expensive AI runs (Phase 2+). Phase 1 transforms are deterministic, so 'always' is fine.">
        <select
          value={value.cacheMode}
          onChange={e => set('cacheMode', e.target.value as 'always' | 'byHash')}
          className="w-full text-xs border border-zinc-300 rounded px-2 py-1"
        >
          <option value="always">Always recompute</option>
          <option value="byHash">Cache by input hash</option>
        </select>
      </Setting>
    </aside>
  );
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[11px] font-medium text-zinc-700">{label}</label>
      {children}
      {hint && <p className="text-[10px] text-zinc-500">{hint}</p>}
    </div>
  );
}
