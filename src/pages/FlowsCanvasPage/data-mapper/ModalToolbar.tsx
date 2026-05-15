import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Props {
  recordCount: number;        // 1 if source is a single record
  recordIndex: number;
  onRecordIndexChange: (i: number) => void;
  previewOpen: boolean;
  onTogglePreview: () => void;
}

export function ModalToolbar({
  recordCount, recordIndex, onRecordIndexChange, previewOpen, onTogglePreview,
}: Props) {
  const { t } = useTranslation('canvas');
  const hasMultipleRecords = recordCount > 1;
  return (
    <div className="flex items-center gap-3 px-3 py-1.5 bg-zinc-50 border-b border-zinc-200 text-[11px] text-zinc-600">
      {hasMultipleRecords && (
        <div className="ml-auto flex items-center gap-1">
          <span>{t('dataMapper.toolbar.record')}</span>
          <button
            type="button"
            onClick={() => onRecordIndexChange(Math.max(0, recordIndex - 1))}
            disabled={recordIndex === 0}
            className="border border-zinc-300 bg-white px-1.5 py-0.5 rounded disabled:opacity-40"
            aria-label={t('dataMapper.toolbar.prevRecord')}
          >
            <ChevronLeft size={11} />
          </button>
          <span className="tabular-nums">{t('dataMapper.toolbar.recordCount', { current: recordIndex + 1, total: recordCount })}</span>
          <button
            type="button"
            onClick={() => onRecordIndexChange(Math.min(recordCount - 1, recordIndex + 1))}
            disabled={recordIndex >= recordCount - 1}
            className="border border-zinc-300 bg-white px-1.5 py-0.5 rounded disabled:opacity-40"
            aria-label={t('dataMapper.toolbar.nextRecord')}
          >
            <ChevronRight size={11} />
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={onTogglePreview}
        className={`${hasMultipleRecords ? '' : 'ml-auto'} border border-zinc-300 bg-white px-2 py-0.5 rounded`}
        data-testid="toolbar-preview-toggle"
      >
        {previewOpen ? t('dataMapper.toolbar.preview.hide') : t('dataMapper.toolbar.preview.show')}
      </button>
    </div>
  );
}
