import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton, SecondaryButton } from '@/components/ui';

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
    <div className="flex items-center gap-3 px-3 py-1.5 bg-muted border-b border-border text-[11px] text-muted-fg">
      {hasMultipleRecords && (
        <div className="ml-auto flex items-center gap-1">
          <span>{t('dataMapper.toolbar.record')}</span>
          <IconButton
            type="button"
            onClick={() => onRecordIndexChange(Math.max(0, recordIndex - 1))}
            disabled={recordIndex === 0}
            aria-label={t('dataMapper.toolbar.prevRecord')}
          >
            <ChevronLeft data-slot="icon" size={11} />
          </IconButton>
          <span className="tabular-nums">{t('dataMapper.toolbar.recordCount', { current: recordIndex + 1, total: recordCount })}</span>
          <IconButton
            type="button"
            onClick={() => onRecordIndexChange(Math.min(recordCount - 1, recordIndex + 1))}
            disabled={recordIndex >= recordCount - 1}
            aria-label={t('dataMapper.toolbar.nextRecord')}
          >
            <ChevronRight data-slot="icon" size={11} />
          </IconButton>
        </div>
      )}
      <SecondaryButton
        type="button"
        onClick={onTogglePreview}
        className={hasMultipleRecords ? '' : 'ml-auto'}
        data-testid="toolbar-preview-toggle"
      >
        {previewOpen ? t('dataMapper.toolbar.preview.hide') : t('dataMapper.toolbar.preview.show')}
      </SecondaryButton>
    </div>
  );
}
