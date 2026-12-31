import { useTranslation } from 'react-i18next';

interface Props {
  inputRecord: unknown;
  outputRecord: unknown;
  recordIndex?: number;
}

export function PreviewPane({ inputRecord, outputRecord, recordIndex }: Props) {
  const { t } = useTranslation('canvas');
  return (
    <div className="grid h-[45%] shrink-0 grid-cols-2 grid-rows-[minmax(0,1fr)] gap-3 p-3 bg-card-bg border-t border-border">
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="text-[10px] text-muted-fg uppercase tracking-wide mb-1">
          {recordIndex !== undefined
            ? t('dataMapper.previewPane.inputWithRecord', { recordIndex })
            : t('dataMapper.previewPane.input')}
        </div>
        <pre className="min-h-0 flex-1 text-xs font-mono bg-fg text-bg p-2 rounded overflow-auto">
          {JSON.stringify(inputRecord, null, 2)}
        </pre>
      </div>
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="text-[10px] text-muted-fg uppercase tracking-wide mb-1">{t('dataMapper.previewPane.output')}</div>
        <pre className="min-h-0 flex-1 text-xs font-mono bg-fg text-bg p-2 rounded overflow-auto">
          {JSON.stringify(outputRecord, null, 2)}
        </pre>
      </div>
    </div>
  );
}
