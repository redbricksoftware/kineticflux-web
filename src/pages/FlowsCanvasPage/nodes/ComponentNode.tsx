import type { NodeProps } from '@xyflow/react';
import { Handle, Position, useReactFlow, useEdges, useNodes } from '@xyflow/react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { Plug, Eye, ArrowRightLeft, X } from 'lucide-react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useManifest, useManifests } from '../Palette/useComponentManifests';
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
  building: 'border-yellow-500',
  built: 'border-green-500',
  failed: 'border-red-500',
  'failed-handled': 'border-orange-500',
  cancelled: 'border-red-900',
  skipped: 'border-zinc-400',
};

/**
 * Header height in px — used to offset handle dots from node top.
 * MUST stay in sync with the h-10 (40px) class on <header>.
 */
const HEADER_HEIGHT_PX = 40;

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

// Substitution context for inputs that declare readOnly: true and contain
// {{backendUrl}} / {{flowId}} / {{triggerId}} placeholders (Webhook trigger).
// flowId comes from the route; triggerId is the node id.
function useNodePlaceholders(nodeId: string) {
  const { id: flowId } = useParams<{ id: string }>();
  return useMemo(
    () => ({
      backendUrl: typeof window !== 'undefined' ? window.location.origin : '',
      flowId: flowId ?? '',
      triggerId: nodeId,
    }),
    [flowId, nodeId],
  );
}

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

  // ── Incoming-edges map ──────────────────────────────────────────────────────
  const allEdges = useEdges();
  const allNodes = useNodes();
  const manifestsById = useManifests();
  const placeholders = useNodePlaceholders(id);

  const incomingByInput = useMemo(() => {
    const map = new Map<string, { upstreamLabel: string; sourceHandle: string; upstreamNodeId: string }>();
    for (const e of allEdges) {
      if (e.target !== id) continue;
      const upstream = allNodes.find((n) => n.id === e.source);
      if (!upstream) continue;
      const upstreamData = upstream.data as ComponentNodeData;
      const upstreamManifest = manifestsById.get(upstreamData.componentId);
      const label = upstreamManifest?.displayName ?? upstreamData.componentId;
      if (typeof e.targetHandle === 'string') {
        map.set(e.targetHandle, {
          upstreamLabel: label,
          sourceHandle: typeof e.sourceHandle === 'string' ? e.sourceHandle : '',
          upstreamNodeId: e.source,
        });
      }
    }
    return map;
  }, [allEdges, allNodes, id, manifestsById]);

  // ── Handle-dot row anchoring (inputs) ──────────────────────────────────────
  // r.offsetTop is measured relative to the row's offsetParent — the xyflow
  // `react-flow__node` wrapper, since nothing between it and the row has
  // `position` set. xyflow's <Handle> is also positioned-absolute against that
  // same wrapper, so the raw `r.offsetTop + r.offsetHeight/2` is already the
  // correct `top` value for the handle (no header-height offset to add).
  const formRef = useRef<HTMLDivElement>(null);
  const [rowOffsets, setRowOffsets] = useState<Map<string, number>>(new Map());

  useLayoutEffect(() => {
    const root = formRef.current;
    if (!root) return;

    const measure = () => {
      const rows = root.querySelectorAll<HTMLElement>('[data-input-row][data-input-name]');
      const next = new Map<string, number>();
      for (const r of Array.from(rows)) {
        const name = r.getAttribute('data-input-name');
        if (name) next.set(name, r.offsetTop + r.offsetHeight / 2);
      }
      setRowOffsets(next);
    };

    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(root);
    // Also observe each row so row-internal height changes (e.g., error messages
    // appearing/disappearing, text-wrap changes) trigger re-measure.
    const rows = root.querySelectorAll<HTMLElement>('[data-input-row]');
    rows.forEach((r) => ro.observe(r));

    return () => ro.disconnect();
  }, [manifest?.inputs]); // depend on manifest.inputs reference so reorder still triggers

  // ── Handle-dot row anchoring (outputs) ─────────────────────────────────────
  const outputFooterRef = useRef<HTMLDivElement>(null);
  const [outputRowOffsets, setOutputRowOffsets] = useState<Map<string, number>>(new Map());

  useLayoutEffect(() => {
    const root = outputFooterRef.current;
    if (!root) return;

    const measure = () => {
      // Each row's offsetTop is relative to the same xyflow node wrapper that
      // <Handle>s are positioned against, so it's already the correct top value
      // — no need to add the footer's offset on top.
      const rows = root.querySelectorAll<HTMLElement>('[data-output-row][data-output-name]');
      const next = new Map<string, number>();
      for (const r of Array.from(rows)) {
        const name = r.getAttribute('data-output-name');
        if (name) next.set(name, r.offsetTop + r.offsetHeight / 2);
      }
      setOutputRowOffsets(next);
    };

    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(root);
    const rows = root.querySelectorAll<HTMLElement>('[data-output-row]');
    rows.forEach((r) => ro.observe(r));

    return () => ro.disconnect();
  }, [manifest?.outputs]); // depend on manifest.outputs reference so reorder still triggers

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

  const advancedCount = manifest.inputs.filter(
    (i) => 'advanced' in i && i.advanced === true,
  ).length;
  const isBuilt = status === 'built';
  const showPreviewEye = isBuilt && !!activeFlowRunId;

  // Inputs that get a handle dot: non-advanced, non-SECRET, non-SECRET_FILE,
  // and not marked noHandle.
  const wirableInputs = manifest.inputs.filter(
    (i) =>
      !('advanced' in i && i.advanced === true) &&
      !('noHandle' in i && (i as { noHandle?: boolean }).noHandle === true) &&
      i.type !== InputTypeENUM.SECRET &&
      i.type !== InputTypeENUM.SECRET_FILE,
  );

  return (
    <>
      <div
        data-status={status}
        className={[
          'rounded-md border-2 bg-card-bg shadow-sm overflow-hidden w-72',
          STATUS_BORDER[status],
          status === 'building' ? 'kf-running-pulse' : '',
          selected ? 'ring-2 ring-indigo-200 dark:ring-indigo-800' : '',
        ].join(' ')}
      >
        {/* h-10 = 40px — MUST stay in sync with HEADER_HEIGHT_PX constant above */}
        <header className="h-10 flex items-center gap-2 px-2.5 py-2 bg-linear-to-r from-blue-50 to-card-bg dark:from-[#1E2A3A] dark:to-card-bg border-b border-border">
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

        <div ref={formRef}>
          {/* Pass nodeId so a cached webhook signing secret (set after Save or
              Rotate via WebhookSecretCacheContext) renders in the in-canvas
              body just like in the side panel. flowId is intentionally
              omitted — Rotate lives only in the panel to keep the canvas
              uncluttered. */}
          <NodeInputForm
            manifest={manifest}
            data={(data as Record<string, unknown>) ?? {}}
            organizationId={organizationId}
            incomingByInput={incomingByInput}
            placeholders={placeholders}
            nodeId={id}
            onChange={setInputValue}
            onUpstreamSelect={(upstreamId) =>
              setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === upstreamId })))
            }
          />
        </div>

        {/* Output anchor rows — one per output, measured for handle placement.
            Visually minimal: just a small label strip on the right side of the node.
            Each row is measured so the source handle aligns with its label center. */}
        {manifest.outputs.length > 0 && (
          <div ref={outputFooterRef} className="border-t border-border bg-muted/50">
            {manifest.outputs.map((o) => (
              <div
                key={o.name}
                data-output-row
                data-output-name={o.name}
                className="flex items-center justify-end px-2.5 py-1 text-[11px] text-muted-fg"
              >
                <span className="truncate">{o.displayName ?? o.name}</span>
                <span
                  className="ml-1 inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ background: handleColor(o.type === 'HANDLE' ? o.handleType : 'data') }}
                />
              </div>
            ))}
          </div>
        )}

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

        {/* Target handles — one per wirable input, anchored to its row */}
        {wirableInputs.map((i) => {
          const offset = rowOffsets.get(i.name);
          // Fallback (just below the header) until layout runs
          const topPx = offset != null ? offset : HEADER_HEIGHT_PX + 8;
          const color =
            i.type === InputTypeENUM.HANDLE
              ? handleColor((i as { accepts: string | readonly string[] }).accepts)
              : handleColor('data');
          return (
            <Handle
              key={i.name}
              id={i.name}
              type="target"
              position={Position.Left}
              style={{
                top: topPx,
                background: color,
                width: 12,
                height: 12,
                border: '2px solid var(--color-card-bg)',
              }}
            />
          );
        })}

        {/* Source handles — one per output, anchored to its output footer row.
            Falls back to stacked center until ResizeObserver fires. */}
        {manifest.outputs.map((o, idx) => {
          const offset = outputRowOffsets.get(o.name);
          // Fallback: distribute evenly if offsets not yet measured
          const topPx = offset ?? HEADER_HEIGHT_PX + 8 + idx * 24;
          return (
            <Handle
              key={o.name}
              id={o.name}
              type="source"
              position={Position.Right}
              style={{
                top: topPx,
                background: handleColor(o.type === 'HANDLE' ? o.handleType : 'data'),
                width: 14,
                height: 14,
                border: '2px solid var(--color-card-bg)',
              }}
            />
          );
        })}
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
