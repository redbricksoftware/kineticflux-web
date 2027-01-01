import { Shuffle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';

interface Props {
  config: DataMapperConfigDTO | undefined;
  onOpen: () => void;
}

export function DataMapperNodeBody({ config, onOpen }: Props) {
  const { t } = useTranslation('canvas');
  const mappings = config?.mappings ?? [];
  const fields = mappings.length;
  // `transforms` is contractually a required array, but guard against
  // malformed/legacy configs where a mapping lacks it — a raw `.length` here
  // would crash the whole node via the error boundary.
  const logic = mappings.filter(m => (m.transforms?.length ?? 0) > 0).length;
  const dynamic = config?.dynamicFields?.length ?? 0;
  const sourceFields = config?.source.inferred.kind === 'object' ? Object.keys(config.source.inferred.fields).length : 0;
  const targetFields = config?.target.inferred.kind === 'object' ? Object.keys(config.target.inferred.fields).length : 0;

  return (
    <div className="px-2.5 py-2 border-b border-border">
      <div className="flex items-center justify-between gap-2 text-[10px] text-muted-fg uppercase tracking-wide mb-2">
        <span>{t('dataMapper.nodeBody.mapping')}</span>
        <span className="normal-case tracking-normal text-muted-fg">{sourceFields} {t('dataMapper.nodeBody.src')} → {targetFields} {t('dataMapper.nodeBody.tgt')}</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 mb-2">
        <Stat label={t('dataMapper.nodeBody.stats.fields')} value={fields} />
        <Stat label={t('dataMapper.nodeBody.stats.logic')} value={logic} />
        <Stat label={t('dataMapper.nodeBody.stats.dynamic')} value={dynamic} />
      </div>
      {config?.dynamicFields && config.dynamicFields.length > 0 && (
        <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-2">
          {t('dataMapper.dynamicBadge')}: {config.dynamicFields.length}
        </div>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs"
        data-testid="open-data-mapper"
      >
        <Shuffle size={11} /> {t('dataMapper.nodeBody.open')}
      </button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center bg-muted rounded py-1.5">
      <div className="text-base font-bold leading-none">{value}</div>
      <div className="text-[9px] text-muted-fg uppercase tracking-wider mt-1">{label}</div>
    </div>
  );
}
