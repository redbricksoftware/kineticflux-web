import { ChevronLeft, ChevronRight, Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton, SecondaryButton } from '@/components/ui';

interface Props {
  recordCount: number;        // 1 if source is a single record
  recordIndex: number;
  onRecordIndexChange: (i: number) => void;
  previewOpen: boolean;
  onTogglePreview: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  readOnly?: boolean;
}

export function ModalToolbar({
  recordCount,
  recordIndex,
  onRecordIndexChange,
  previewOpen,
  onTogglePreview,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  readOnly = false,
}: Props) {
  const { t } = useTranslation('canvas');
  const hasMultipleRecords = recordCount > 1;
  return (
    <div className="flex items-center gap-3 px-3 py-1.5 bg-muted border-b border-border text-[11px] text-muted-fg">
      {!readOnly && onUndo && onRedo && (
        <div className="flex items-center gap-1">
          <IconButton
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label={t('dataMapper.toolbar.undo')}
            title={t('dataMapper.toolbar.undo')}
            data-testid="mapper-undo"
          >
            <Undo2 data-slot="icon" size={13} />
          </IconButton>
          <IconButton
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label={t('dataMapper.toolbar.redo')}
            title={t('dataMapper.toolbar.redo')}
            data-testid="mapper-redo"
          >
            <Redo2 data-slot="icon" size={13} />
          </IconButton>
        </div>
      )}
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
