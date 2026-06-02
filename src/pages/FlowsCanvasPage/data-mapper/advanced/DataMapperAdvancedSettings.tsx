import { useTranslation } from 'react-i18next';
import { CancelButton, Select, Textarea } from '@/components/ui';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';

interface Props {
  value: DataMapperConfigDTO;
  onChange: (v: DataMapperConfigDTO) => void;
  onClose: () => void;
}

export function DataMapperAdvancedSettings({ value, onChange, onClose }: Props) {
  const { t } = useTranslation('canvas');
  const set = <K extends keyof DataMapperConfigDTO>(k: K, v: DataMapperConfigDTO[K]) =>
    onChange({ ...value, [k]: v });

  return (
    <aside className="w-72 border-l border-border bg-card-bg p-3 flex flex-col gap-3 overflow-y-auto">
      <div className="flex items-center justify-between">
        <strong className="text-xs">{t('dataMapper.advanced.title')}</strong>
        <CancelButton type="button" onClick={onClose}>{t('dataMapper.advanced.close')}</CancelButton>
      </div>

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
            value={value.fallbackPayload === undefined ? '' : JSON.stringify(value.fallbackPayload, null, 2)}
            onChange={e => {
              try { set('fallbackPayload', JSON.parse(e.target.value || 'null')); }
              catch { /* keep typing */ }
            }}
            className="font-mono h-24"
            resizable={false}
          />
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
    </aside>
  );
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[11px] font-medium text-fg">{label}</label>
      {children}
      {hint && <p className="text-[10px] text-muted-fg">{hint}</p>}
    </div>
  );
}
