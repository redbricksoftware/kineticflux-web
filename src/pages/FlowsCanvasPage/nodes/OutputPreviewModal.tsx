import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { VertexStatus } from '../runs/runStatus';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { JsonTree } from '../runs/JsonTree';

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
  const [tab, setTab] = useState<'output' | 'input'>('output');

  const outputQ = useVertexOutput({
    orgId,
    flowRunId,
    vertexId,
    status,
    enabled: true,
  });

  const fullOutput = outputQ.data?.output;
  const scopedOutput =
    portKey && fullOutput && typeof fullOutput === 'object' && fullOutput !== null
      ? (fullOutput as Record<string, unknown>)[portKey]
      : fullOutput;
  const rootLabel = portKey ?? 'output';

  // Rendered via createPortal to document.body so the modal escapes its
  // xyflow-node ancestor — that ancestor is transformed (`translate(x,y)`)
  // which silently re-anchors `position: fixed` and lets wheel events bubble
  // back into the ReactFlow viewport. Portalling also makes text selection /
  // copy-out work without inheriting `user-select: none` from node styling.
  return createPortal(
    <div
      data-testid="output-preview-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
      onWheel={(e) => e.stopPropagation()}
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
          <button type="button" onClick={onClose} aria-label="Close" className="text-muted-fg hover:text-fg">
            <X size={14} />
          </button>
        </div>

        <div className="flex shrink-0 border-b border-border">
          {(['output', 'input'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={[
                'flex-1 py-1.5 text-xs font-medium capitalize transition-colors',
                tab === t
                  ? 'border-b-2 border-primary text-fg'
                  : 'text-muted-fg hover:text-fg',
              ].join(' ')}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3 select-text">
          {tab === 'output' && (
            <>
              {outputQ.isLoading && <p className="text-xs text-muted-fg">Loading…</p>}
              {outputQ.isError && <p className="text-xs text-red-500">Failed to load output.</p>}
              {outputQ.data && (
                scopedOutput === undefined || scopedOutput === null
                  ? <p className="text-xs italic text-muted-fg">No output data.</p>
                  : <JsonTree value={scopedOutput} rootLabel={rootLabel} />
              )}
            </>
          )}
          {tab === 'input' && (
            <p className="text-xs italic text-muted-fg">Input snapshot coming soon.</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
