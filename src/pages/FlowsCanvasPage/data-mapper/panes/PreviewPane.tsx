import { useTranslation } from 'react-i18next';

interface Props {
  inputRecord: unknown;
  outputRecord: unknown;
  recordIndex?: number;
}

export function PreviewPane({ inputRecord, outputRecord, recordIndex }: Props) {
  const { t } = useTranslation('canvas');
  return (
    <div className="grid grid-cols-2 gap-3 p-3 bg-white border-t border-zinc-200 h-32 overflow-auto">
      <div>
        <div className="text-[9px] text-zinc-500 uppercase tracking-wide mb-1">
          {recordIndex !== undefined
            ? t('dataMapper.previewPane.inputWithRecord', { recordIndex })
            : t('dataMapper.previewPane.input')}
        </div>
        <pre className="text-[10px] font-mono bg-zinc-900 text-zinc-100 p-2 rounded overflow-auto">
          {JSON.stringify(inputRecord, null, 2)}
        </pre>
      </div>
      <div>
        <div className="text-[9px] text-zinc-500 uppercase tracking-wide mb-1">{t('dataMapper.previewPane.output')}</div>
        <pre className="text-[10px] font-mono bg-zinc-900 text-zinc-100 p-2 rounded overflow-auto">
          {JSON.stringify(outputRecord, null, 2)}
        </pre>
      </div>
    </div>
  );
}
