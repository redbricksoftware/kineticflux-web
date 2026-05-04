import { useState } from 'react';
import { X } from 'lucide-react';
import type { Edge } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { RunErrorSummary, VertexOutputSummary } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { useRunError } from '@/api/runs/useRunError';
import { useRunEventsContext } from './RunEventsContext';
import { buildInputRows, type InputRow } from './inputDisplay';
import { JsonTree } from './JsonTree';
import type { VertexStatus } from './runStatus';

const AUTO_FETCH_THRESHOLD = 8192;

interface Props {
  orgId: string;
  flowRunId: string;
  nodeId: string;
  nodeData: Record<string, unknown>;
  manifest: ComponentManifestDTO;
  edges: ReadonlyArray<Edge>;
  /** Latest SSE error summary for the vertex — set when status is failed/failed-handled. */
  sseError: RunErrorSummary | undefined;
  /** Latest SSE output summary — set when status is built. */
  outputSummary: VertexOutputSummary | undefined;
  onClose: () => void;
}

export function RunInspectorPanel(props: Props) {
  const { orgId, flowRunId, nodeId, nodeData, manifest, edges, sseError, outputSummary, onClose } = props;
  const { runStatus, vertexStatus } = useRunEventsContext();
  const status = vertexStatus.get(nodeId);

  const isBuilt = status === 'built';
  const isFailed = status === 'failed' || status === 'failed-handled';
  const sizeUnderThreshold = !!outputSummary && outputSummary.size <= AUTO_FETCH_THRESHOLD;

  const outputQ = useVertexOutput({
    orgId,
    flowRunId,
    vertexId: nodeId,
    status,
    enabled: isBuilt && sizeUnderThreshold,
  });

  const errorQ = useRunError({
    orgId,
    flowRunId,
    runStatus,
    enabled: runStatus === 'failed' || runStatus === 'timed_out',
  });

  const rows = buildInputRows(manifest, nodeData, edges, nodeId);

  return (
    <aside
      className="w-80 border-l border-zinc-200 bg-white p-3 flex flex-col gap-3 overflow-y-auto"
      data-testid="run-inspector-panel"
    >
      <header className="flex items-center justify-between border-b border-zinc-200 pb-2">
        <div className="flex flex-col">
          <strong className="text-sm">{manifest.displayName}</strong>
          <span className="text-[10px] text-zinc-500">{nodeId}</span>
        </div>
        <div className="flex items-center gap-2">
          {status && <StatusDot status={status} />}
          <button type="button" onClick={onClose} aria-label="Close inspector" className="text-zinc-500 hover:text-zinc-900">
            <X size={14} />
          </button>
        </div>
      </header>

      {isFailed && sseError && (
        <section>
          <SectionLabel>Error</SectionLabel>
          <div className="mt-1 rounded bg-red-50 p-2 text-[11px] text-red-900 font-mono">
            <div className="font-semibold">{sseError.errorType}</div>
            <div>{sseError.message}</div>
          </div>
          {errorQ.data?.error?.details?.vertexId === nodeId && errorQ.data.error.stack && (
            <pre className="mt-1 max-h-48 overflow-auto rounded bg-zinc-50 p-2 text-[10px] whitespace-pre-wrap">{errorQ.data.error.stack}</pre>
          )}
        </section>
      )}

      <section>
        <SectionLabel>Inputs (authored)</SectionLabel>
        <div className="mt-1 flex flex-col gap-1">
          {rows.length === 0 && <div className="text-[11px] text-zinc-400 italic">— no inputs —</div>}
          {rows.map((r) => <InputRowView key={r.name} row={r} />)}
        </div>
      </section>

      {isBuilt && (
        <section>
          <SectionLabel>Output</SectionLabel>
          {outputSummary && (
            <div className="mt-1 text-[10px] text-zinc-500">
              keys: [{outputSummary.keys.join(', ')}] · {outputSummary.size}B
            </div>
          )}
          {sizeUnderThreshold ? (
            outputQ.isLoading ? (
              <div className="mt-1 text-[11px] text-zinc-500">Loading…</div>
            ) : outputQ.isError ? (
              <RetryRow message="Failed to load output" onRetry={() => void outputQ.refetch()} />
            ) : (
              outputQ.data && <div className="mt-1"><JsonTree value={outputQ.data.output} rootLabel="output" /></div>
            )
          ) : (
            <ManualLoadOutput orgId={orgId} flowRunId={flowRunId} vertexId={nodeId} status={status} />
          )}
        </section>
      )}
    </aside>
  );
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === 'built' ? 'bg-emerald-500' :
    status === 'failed' || status === 'failed-handled' ? 'bg-red-500' :
    status === 'building' ? 'bg-blue-500' :
    status === 'cancelled' ? 'bg-zinc-400' :
    'bg-zinc-300';
  return (
    <span className="inline-flex items-center gap-1 text-[10px] text-zinc-600">
      <span className={`inline-block h-2 w-2 rounded-full ${color}`} />
      {status}
    </span>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[10px] uppercase tracking-wide text-zinc-500">{children}</div>;
}

function RetryRow({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-1 flex items-center justify-between rounded bg-amber-50 p-2 text-[11px] text-amber-900">
      <span>{message}</span>
      <button type="button" onClick={onRetry} className="underline">Retry</button>
    </div>
  );
}

function InputRowView({ row }: { row: InputRow }) {
  if (row.kind === 'secret-ref') {
    return (
      <div className="flex items-baseline gap-2 text-[11px]">
        <span className="text-zinc-500">{row.label}</span>
        <span className="rounded bg-yellow-100 text-yellow-900 px-1.5 py-0.5 text-[10px] font-mono">🔒 secretRef {row.refId}</span>
      </div>
    );
  }
  if (row.kind === 'upstream') {
    return (
      <div className="flex items-baseline gap-2 text-[11px]">
        <span className="text-zinc-500">{row.label}</span>
        <span className="rounded bg-blue-100 text-blue-900 px-1.5 py-0.5 text-[10px] font-mono">↳ from {row.sourceVertexId}.{row.sourcePort}</span>
      </div>
    );
  }
  return (
    <div className="flex items-baseline gap-2 text-[11px]">
      <span className="text-zinc-500">{row.label}</span>
      <span className="font-mono text-zinc-800 break-all">{row.display}</span>
    </div>
  );
}

function ManualLoadOutput(props: { orgId: string; flowRunId: string; vertexId: string; status: VertexStatus | undefined }) {
  const [load, setLoad] = useState(false);
  // Re-uses the same query key as the parent's idle hook; react-query dedupes the cache entry.
  const q = useVertexOutput({
    orgId: props.orgId,
    flowRunId: props.flowRunId,
    vertexId: props.vertexId,
    status: props.status,
    enabled: load,
  });
  if (!load) {
    return (
      <button
        type="button"
        onClick={() => setLoad(true)}
        className="mt-1 rounded border border-zinc-200 px-2 py-1 text-[11px] text-zinc-700 hover:bg-zinc-50"
      >
        Load full output
      </button>
    );
  }
  if (q.isLoading) return <div className="mt-1 text-[11px] text-zinc-500">Loading…</div>;
  if (q.isError) return <RetryRow message="Failed to load output" onRetry={() => void q.refetch()} />;
  return q.data ? <div className="mt-1"><JsonTree value={q.data.output} rootLabel="output" /></div> : null;
}
