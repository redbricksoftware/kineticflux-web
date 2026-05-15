import { Shuffle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';

interface Props {
  config: DataMapperConfigDTO | undefined;
  onOpen: () => void;
}

export function DataMapperNodeBody({ config, onOpen }: Props) {
  const { t } = useTranslation('canvas');
  const mappings = config?.mappings ?? [];
  const fields = mappings.length;
  const logic = mappings.filter(m => m.transforms.length > 0).length;
  const dynamic = config?.dynamicFields?.length ?? 0;
  const sourceFields = config?.source.inferred.kind === 'object' ? Object.keys(config.source.inferred.fields).length : 0;
  const targetFields = config?.target.inferred.kind === 'object' ? Object.keys(config.target.inferred.fields).length : 0;

  return (
    <div className="px-2.5 py-2 border-b border-zinc-100">
      <div className="flex items-center justify-between text-[10px] text-zinc-400 uppercase tracking-wide mb-2">
        <span>{t('dataMapper.nodeBody.mapping')}</span>
        <span className="normal-case tracking-normal text-zinc-500">{sourceFields} {t('dataMapper.nodeBody.src')} → {targetFields} {t('dataMapper.nodeBody.tgt')}</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 mb-2">
        <Stat label={t('dataMapper.nodeBody.stats.fields')} value={fields} />
        <Stat label={t('dataMapper.nodeBody.stats.logic')} value={logic} />
        <Stat label={t('dataMapper.nodeBody.stats.dynamic')} value={dynamic} />
      </div>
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
    <div className="text-center bg-zinc-100 rounded py-1.5">
      <div className="text-base font-bold leading-none">{value}</div>
      <div className="text-[9px] text-zinc-500 uppercase tracking-wider mt-1">{label}</div>
    </div>
  );
}
