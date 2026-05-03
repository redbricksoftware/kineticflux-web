import { ChevronLeft, ChevronRight } from 'lucide-react';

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
  const hasMultipleRecords = recordCount > 1;
  return (
    <div className="flex items-center gap-3 px-3 py-1.5 bg-zinc-50 border-b border-zinc-200 text-[11px] text-zinc-600">
      {hasMultipleRecords && (
        <div className="ml-auto flex items-center gap-1">
          <span>Record</span>
          <button
            type="button"
            onClick={() => onRecordIndexChange(Math.max(0, recordIndex - 1))}
            disabled={recordIndex === 0}
            className="border border-zinc-300 bg-white px-1.5 py-0.5 rounded disabled:opacity-40"
            aria-label="Previous record"
          >
            <ChevronLeft size={11} />
          </button>
          <span className="tabular-nums">{recordIndex + 1} of {recordCount}</span>
          <button
            type="button"
            onClick={() => onRecordIndexChange(Math.min(recordCount - 1, recordIndex + 1))}
            disabled={recordIndex >= recordCount - 1}
            className="border border-zinc-300 bg-white px-1.5 py-0.5 rounded disabled:opacity-40"
            aria-label="Next record"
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
        {previewOpen ? 'Hide preview' : 'Preview ▸'}
      </button>
    </div>
  );
}
