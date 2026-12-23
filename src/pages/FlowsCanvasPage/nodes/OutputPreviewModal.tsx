import { useState } from 'react';
import { Dialog } from '@headlessui/react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CANVAS_TERMINAL_RUN_STATUSES, type VertexStatus } from '@/lib/runStatus';
import { useVertexInput } from '@/api/runs/useVertexInput';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { JsonTree } from '../runs/JsonTree';
import { useRunNodeStatusContext } from '../runs/RunEventsContext';

interface OutputPreviewModalProps {
  orgId: string;
  flowRunId: string;
  vertexId: string;
  displayName: string;
  status: VertexStatus;
  onClose: () => void;
  /**
   * When set, the modal scopes the JSON tree to `output[portKey]` and uses
   * the port name as the root label. Used by the run inspector's upstream
   * pill — the user asked "what's at <upstream>.<port>?", so we show exactly
   * that slice instead of the whole multi-port output.
   */
  portKey?: string;
}

export function OutputPreviewModal({
  orgId,
  flowRunId,
  vertexId,
  displayName,
  status,
  onClose,
  portKey,
}: OutputPreviewModalProps) {
  const { t } = useTranslation('canvas');
  const [tab, setTab] = useState<'output' | 'input'>('output');
  // svc has the outputs, also those that the inputs are made of, only once the run is over.
  const runEnded = CANVAS_TERMINAL_RUN_STATUSES.has(useRunNodeStatusContext().runStatus);

  const outputQ = useVertexOutput({
    orgId,
    flowRunId,
    vertexId,
    status,
    enabled: runEnded,
  });

  // Lazy-fetch input only when the user opens the Input tab. The server-side
  // reconstruction is cheap (one FlowRun row read) but there's no need to
  // pay it for the common path where the user only inspects output. Bug #6.
  const inputQ = useVertexInput({
    orgId,
    flowRunId,
    vertexId,
    status,
    enabled: runEnded && tab === 'input',
  });

  const fullOutput = outputQ.data?.output;
  const scopedOutput =
    portKey && fullOutput && typeof fullOutput === 'object' && fullOutput !== null
      ? (fullOutput as Record<string, unknown>)[portKey]
      : fullOutput;
  const rootLabel = portKey ?? 'output';

  // WEB-XUX-007: uses headlessui's Dialog (the same primitive backing
  // FormDialog/ConfirmDialog elsewhere) rather than a hand-rolled <div>, so
  // this gets role="dialog"/aria-modal, Escape-to-close, and a focus
  // trap + restore-on-close for free. Dialog portals to document.body on its
  // own, which is also what escapes this modal's xyflow-node ancestor — that
  // ancestor is transformed (`translate(x,y)`) which would otherwise silently
  // re-anchor `position: fixed` and let wheel events bubble back into the
  // ReactFlow viewport. Portalling also makes text selection / copy-out work
  // without inheriting `user-select: none` from node styling.
  return (
    <Dialog
      open
      onClose={onClose}
      aria-label={displayName}
      data-testid="output-preview-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
      onWheel={(e: React.WheelEvent) => e.stopPropagation()}
    >
      <div
        className="relative w-120 max-h-[70vh] flex flex-col rounded-lg border border-border bg-card-bg shadow-xl select-text"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2.5">
          <div>
            <p className="text-sm font-semibold text-fg">{displayName}</p>
            <p className="font-mono text-[10px] text-muted-fg">{vertexId}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('run.preview.close')} className="text-muted-fg hover:text-fg">
            <X size={14} />
          </button>
        </div>

        <div className="flex shrink-0 border-b border-border">
          {(['output', 'input'] as const).map((tabKey) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setTab(tabKey)}
              className={[
                'flex-1 py-1.5 text-xs font-medium capitalize transition-colors',
                tab === tabKey
                  ? 'border-b-2 border-primary text-fg'
                  : 'text-muted-fg hover:text-fg',
              ].join(' ')}
            >
              {t(`run.preview.tab.${tabKey}`)}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3 select-text">
          {!runEnded && <p className="text-xs text-muted-fg">{t('run.outputAfterRun')}</p>}
          {tab === 'output' && (
            <>
              {outputQ.isLoading && <p className="text-xs text-muted-fg">{t('run.preview.loading')}</p>}
              {outputQ.isError && <p className="text-xs text-red-500">{t('run.preview.failed')}</p>}
              {outputQ.data && (
                scopedOutput === undefined || scopedOutput === null
                  ? <p className="text-xs italic text-muted-fg">{t('run.preview.noData')}</p>
                  : <JsonTree value={scopedOutput} rootLabel={rootLabel} />
              )}
            </>
          )}
          {tab === 'input' && (
            <>
              {inputQ.isLoading && <p className="text-xs text-muted-fg">{t('run.preview.loading')}</p>}
              {inputQ.isError && <p className="text-xs text-red-500">{t('run.preview.failed')}</p>}
              {inputQ.data && (
                inputQ.data.input === null || (typeof inputQ.data.input === 'object' && Object.keys(inputQ.data.input).length === 0)
                  ? <p className="text-xs italic text-muted-fg">{t('run.preview.noData')}</p>
                  : <JsonTree value={inputQ.data.input} rootLabel="input" />
              )}
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
