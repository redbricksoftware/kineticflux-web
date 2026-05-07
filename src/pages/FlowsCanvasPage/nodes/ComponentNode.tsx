import type { NodeProps } from '@xyflow/react';
import { Handle, Position, useReactFlow } from '@xyflow/react';
import { useCallback, useState } from 'react';
import { Plug, Eye, ArrowRightLeft, X } from 'lucide-react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useManifest } from '../Palette/useComponentManifests';
import { useAuthStore } from '@/auth/authStore';
import { handleColor } from './handleColors';
import { NodeInputForm } from './NodeInputForm';
import { AssistVertexButton } from './AssistVertexButton';
import { VertexRunButton } from './VertexRunButton';
import { useRunEventsContext } from '../runs/RunEventsContext';
import type { VertexStatus } from '../runs/runStatus';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useCanvasRunControls } from './CanvasRunControlsContext';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { JsonTree } from '../runs/JsonTree';

const STATUS_BORDER: Record<VertexStatus, string> = {
  pending: 'border-zinc-300',
  building: 'border-zinc-300',
  built: 'border-green-500',
  failed: 'border-red-500',
  'failed-handled': 'border-orange-500',
  cancelled: 'border-red-900',
  skipped: 'border-zinc-400',
};

function UnknownNodeFallback({ id }: { id: string }) {
  return (
    <div className="rounded-md border-2 border-red-500 bg-card-bg p-2 text-xs text-red-600 dark:text-red-400" role="alert">
      <div className="font-semibold">Unknown component</div>
      <div className="font-mono text-[10px]">{id}</div>
    </div>
  );
}

function ComponentIcon({ name }: { name: string }) {
  void name;
  return <Plug size={14} />;
}

// ── Output preview modal ──────────────────────────────────────────────────────

interface OutputPreviewModalProps {
  orgId: string;
  flowRunId: string;
  vertexId: string;
  displayName: string;
  status: VertexStatus;
  onClose: () => void;
}

function OutputPreviewModal({ orgId, flowRunId, vertexId, displayName, status, onClose }: OutputPreviewModalProps) {
  const [tab, setTab] = useState<'output' | 'input'>('output');

  const outputQ = useVertexOutput({
    orgId,
    flowRunId,
    vertexId,
    status,
    enabled: true,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="relative w-120 max-h-[70vh] flex flex-col rounded-lg border border-border bg-card-bg shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2.5">
          <div>
            <p className="text-sm font-semibold text-fg">{displayName}</p>
            <p className="font-mono text-[10px] text-muted-fg">{vertexId}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-muted-fg hover:text-fg">
            <X size={14} />
          </button>
        </div>

        {/* Tabs */}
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

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-auto p-3">
          {tab === 'output' && (
            <>
              {outputQ.isLoading && <p className="text-xs text-muted-fg">Loading…</p>}
              {outputQ.isError && <p className="text-xs text-red-500">Failed to load output.</p>}
              {outputQ.data && (
                outputQ.data.output
                  ? <JsonTree value={outputQ.data.output} rootLabel="output" />
                  : <p className="text-xs italic text-muted-fg">No output data.</p>
              )}
            </>
          )}
          {tab === 'input' && (
            <p className="text-xs italic text-muted-fg">Input snapshot coming soon.</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ── ComponentNode ─────────────────────────────────────────────────────────────

export function ComponentNode({
  id,
  data,
  selected,
}: NodeProps & { data: ComponentNodeData }) {
  const componentId = (data as ComponentNodeData).componentId;
  const manifest = useManifest(componentId);
  const { setNodes } = useReactFlow();
  const organizationId = useAuthStore(
    (s) => s.userPermissions.find((p) => p.organizationId !== null)?.organizationId ?? '',
  );
  const { vertexStatus, vertexOutputSummaries } = useRunEventsContext();
  const { activeFlowRunId } = useCanvasRunControls();
  const status: VertexStatus = vertexStatus.get(id) ?? 'pending';
  const outputSummary = vertexOutputSummaries.get(id);
  const [previewOpen, setPreviewOpen] = useState(false);

  const setInputValue = useCallback(
    (inputName: string, value: unknown) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === id
            ? {
                ...n,
                data: { ...(n.data as ComponentNodeData), [inputName]: value } as ComponentNodeData,
              }
            : n,
        ),
      );
      const assistStore = useComponentAssistStore.getState();
      if (assistStore.openVertexId === id) {
        assistStore.noteUserEdit(inputName);
      }
    },
    [id, setNodes],
  );

  if (!manifest) return <UnknownNodeFallback id={componentId} />;

  const handleInputs = manifest.inputs.filter((i) => i.type === InputTypeENUM.HANDLE);
  const advancedCount = manifest.inputs.filter(
    (i) => i.type !== InputTypeENUM.HANDLE && 'advanced' in i && i.advanced === true,
  ).length;
  const isBuilt = status === 'built';
  const showPreviewEye = isBuilt && !!activeFlowRunId;

  return (
    <>
      <div
        data-status={status}
        className={[
          'rounded-md border-2 bg-card-bg shadow-sm overflow-hidden w-72',
          STATUS_BORDER[status],
          status === 'building' ? 'kf-running-pulse' : '',
          selected ? 'ring-2 ring-indigo-300 dark:ring-indigo-800' : '',
        ].join(' ')}
      >
        <header className="flex items-center gap-2 px-2.5 py-2 bg-linear-to-r from-blue-50 to-card-bg dark:from-[#1E2A3A] dark:to-card-bg border-b border-border">
          <span className="w-5 h-5 bg-card-bg rounded flex items-center justify-center text-muted-fg">
            <ComponentIcon name={manifest.icon} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold leading-tight text-fg">{manifest.displayName}</div>
            <div className="text-[10px] text-muted-fg leading-tight">
              {manifest.category.toLowerCase()} · v{manifest.version}
            </div>
          </div>
          <AssistVertexButton vertexId={id} assistEnabled={manifest.assistEnabled} />
          <VertexRunButton vertexId={id} />
        </header>

        <NodeInputForm
          manifest={manifest}
          data={(data as Record<string, unknown>) ?? {}}
          organizationId={organizationId}
          onChange={setInputValue}
        />

        {/* Footer icon bar */}
        <footer className="flex items-center border-t border-border bg-muted px-2 py-1">
          {/* Inputs count */}
          <div
            className="flex flex-1 items-center gap-1 text-[11px] text-muted-fg"
            title={`${manifest.inputs.length} input${manifest.inputs.length !== 1 ? 's' : ''}${advancedCount > 0 ? ` (${advancedCount} advanced)` : ''}`}
          >
            <Plug size={12} />
            <span>{manifest.inputs.length}</span>
          </div>

          {/* Preview eye — only when built */}
          {showPreviewEye && (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              aria-label="Preview output"
              title={outputSummary ? `Output: ${outputSummary.keys.join(', ')} (${outputSummary.size}B)` : 'Preview output'}
              className="flex items-center justify-center rounded p-1 text-green-600 hover:bg-border dark:text-green-400"
            >
              <Eye size={13} />
            </button>
          )}
          {!showPreviewEye && <div className="flex-none w-6" />}

          {/* Outputs count */}
          <div
            className="flex flex-1 items-center justify-end gap-1 text-[11px] text-muted-fg"
            title={manifest.outputs.map((o) => o.name).join(', ') || 'No outputs'}
          >
            <span>{manifest.outputs.length}</span>
            <ArrowRightLeft size={12} />
          </div>
        </footer>

        {handleInputs.map((i) => (
          <Handle
            key={i.name}
            id={i.name}
            type="target"
            position={Position.Left}
            style={{
              background: handleColor(i.accepts),
              width: 14,
              height: 14,
              border: '2px solid var(--color-card-bg)',
            }}
          />
        ))}
        {manifest.outputs.map((o) => (
          <Handle
            key={o.name}
            id={o.name}
            type="source"
            position={Position.Right}
            style={{
              background: handleColor(
                o.type === 'HANDLE' ? o.handleType : 'data',
              ),
              width: 14,
              height: 14,
              border: '2px solid var(--color-card-bg)',
            }}
          />
        ))}
      </div>

      {/* Output preview modal */}
      {previewOpen && activeFlowRunId && (
        <OutputPreviewModal
          orgId={organizationId}
          flowRunId={activeFlowRunId}
          vertexId={id}
          displayName={manifest.displayName}
          status={status}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </>
  );
}

