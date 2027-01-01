import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Edge, Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { RunErrorSummary, VertexOutputSummary } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { CANVAS_TERMINAL_RUN_STATUSES } from '@/lib/runStatus';
import { useRunError } from '@/api/runs/useRunError';
import { redactRunText } from '@/lib/redactRunOutput';
import { RUN_FAILURE_NAMESPACES, runFailureOf } from '@/modals/shared/runErrors';
import { useRunNodeStatusContext } from './RunEventsContext';
import { buildInputRows, type InputRow } from './inputDisplay';
import { JsonTree } from './JsonTree';
import { OutputPreviewModal } from '../nodes/OutputPreviewModal';
import type { VertexStatus } from '@/lib/runStatus';
import { CancelButton, SecondaryButton } from '@/components/ui';

const AUTO_FETCH_THRESHOLD = 8192;

interface Props {
  orgId: string;
  flowRunId: string;
  nodeId: string;
  nodeData: Record<string, unknown>;
  manifest: ComponentManifestDTO;
  edges: ReadonlyArray<Edge>;
  /**
   * Canvas nodes + manifest registry. Optional so existing callers/tests work,
   * but required for the "click upstream pill → open upstream output" flow to
   * resolve the upstream vertex's display name and component manifest. When
   * absent, the pill renders as a static badge.
   */
  nodes?: ReadonlyArray<Node>;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
  /** Latest SSE error summary for the vertex — set when status is failed/failed-handled. */
  sseError: RunErrorSummary | undefined;
  /** Latest SSE output summary — set when status is built. */
  outputSummary: VertexOutputSummary | undefined;
}

interface UpstreamModalState {
  vertexId: string;
  displayName: string;
  status: VertexStatus;
  portKey: string;
}

export function RunInspectorPanel(props: Props) {
  const { t } = useTranslation(['canvas', ...RUN_FAILURE_NAMESPACES]);
  const { orgId, flowRunId, nodeId, nodeData, manifest, edges, nodes, manifestsById, sseError, outputSummary } = props;
  const { runStatus, vertexStatus } = useRunNodeStatusContext();
  const status = vertexStatus.get(nodeId);
  const [upstreamModal, setUpstreamModal] = useState<UpstreamModalState | null>(null);

  const onPillClick = (sourceVertexId: string, sourcePort: string) => {
    if (!nodes || !manifestsById) return;
    const upstream = nodes.find((n) => n.id === sourceVertexId);
    if (!upstream) return;
    const upstreamData = upstream.data as ComponentNodeData;
    const upstreamManifest = manifestsById.get(upstreamData.componentId);
    const displayName = upstreamManifest?.displayName ?? upstreamData.componentId ?? sourceVertexId;
    const upstreamStatus = vertexStatus.get(sourceVertexId) ?? 'pending';
    setUpstreamModal({ vertexId: sourceVertexId, displayName, status: upstreamStatus, portKey: sourcePort });
  };
  const canOpenUpstream = Boolean(nodes && manifestsById);

  const runEnded = CANVAS_TERMINAL_RUN_STATUSES.has(runStatus);
  const isBuilt = status === 'built';
  const isFailed = status === 'failed' || status === 'failed-handled';
  const sizeUnderThreshold = !!outputSummary && outputSummary.size <= AUTO_FETCH_THRESHOLD;

  const outputQ = useVertexOutput({
    orgId,
    flowRunId,
    vertexId: nodeId,
    status,
    // svc has the outputs only once the run is over.
    enabled: runEnded && isBuilt && sizeUnderThreshold,
  });

  const errorQ = useRunError({
    orgId,
    flowRunId,
    runStatus,
    enabled: runStatus === 'failed' || runStatus === 'timed_out',
  });

  const rows = buildInputRows(manifest, nodeData, edges, nodeId);

  const connectorInputNames = new Set(
    manifest.inputs
      .filter((i) => i.type === InputTypeENUM.CONNECTOR_INSTANCE || i.name === 'connectorInstanceId')
      .map((i) => i.name),
  );
  const hasConnectorInput = rows.some((r) => r.kind === 'value' && connectorInputNames.has(r.name));
  const connectorInstancesQ = useConnectorInstances(hasConnectorInput ? orgId : '');
  const connectorNameById = new Map(
    (connectorInstancesQ.data ?? []).map((inst) => [inst.connectorInstanceId, inst.name]),
  );

  function resolveVertexName(vertexId: string): string {
    if (!nodes) return vertexId;
    const target = nodes.find((n) => n.id === vertexId);
    if (!target) return vertexId;
    const data = target.data as ComponentNodeData | undefined;
    const targetManifest = data?.componentId ? manifestsById?.get(data.componentId) : undefined;
    return targetManifest?.displayName ?? data?.componentId ?? vertexId;
  }

  const displayRows: InputRow[] = rows.map((r) => {
    if (r.kind === 'value' && connectorInputNames.has(r.name)) {
      const name = connectorNameById.get(r.display);
      return name ? { ...r, display: name } : r;
    }
    return r;
  });

  return (
    <div className="flex flex-col gap-3" data-testid="run-inspector-panel">
      {isFailed && sseError && (() => {
        const failure = runFailureOf(
          { ...sseError, details: { vertexId: nodeId } },
          t,
          nodes ?? [{ id: nodeId, data: { ...nodeData, componentId: manifest.componentId } }],
          manifestsById ? [...manifestsById.values()] : [manifest],
        );
        const rawMsg = redactRunText(sseError.message);
        return (
          <section>
            <SectionLabel>{t('run.error')}</SectionLabel>
            <div className="mt-1 rounded bg-red-50 p-2 text-[11px] text-red-900 font-mono dark:bg-red-950 dark:text-red-200">
              <div className="font-semibold">{sseError.errorType}</div>
              {failure?.translated ? (
                <>
                  <div className="mt-0.5 font-sans">{failure.text}</div>
                  {failure.text !== rawMsg && (
                    <details className="mt-1 font-sans">
                      <summary className="cursor-pointer text-[11px] text-red-800/80 hover:text-red-900 dark:text-red-200/80 dark:hover:text-red-100">
                        {t('runs:snapshotInspector.errorDetail.rawDetails')}
                      </summary>
                      <div className="mt-1 font-mono whitespace-pre-wrap">{rawMsg}</div>
                    </details>
                  )}
                </>
              ) : (
                <div>{rawMsg}</div>
              )}
              {sseError.userMessage && sseError.userMessage !== sseError.message && (
                <div className="mt-1 font-sans">{redactRunText(sseError.userMessage)}</div>
              )}
            </div>
          {errorQ.data?.error?.details?.vertexId === nodeId && errorQ.data.error.stack && (
            // web-26-F6 / web-07-F4: the stack is redacted on two layers before it
            // reaches here — the runner strips absolute FS paths at write time
            // (redactErrorForDb → redactStack), and svc RunInspectorService.getError
            // scrubs secret-named keys, whole-value secrets, and inline secret-shaped
            // tokens from the message/stack (redactSecretsDeep + redactSecretsFromText,
            // WEB-SEC-006/007). Still gate it behind a collapsed <details> so raw
            // frames aren't shown on first paint and an operator must opt in to expand.
            <details className="mt-1">
              <summary className="cursor-pointer text-[11px] text-muted-fg hover:text-fg">
                {t('run.stackTrace.show')}
              </summary>
              <pre className="mt-1 max-h-48 overflow-auto rounded bg-muted p-2 text-[10px] whitespace-pre-wrap">{errorQ.data.error.stack}</pre>
            </details>
          )}
        </section>
        );
      })()}

      <section>
        <SectionLabel>{t('run.inputsAuthored')}</SectionLabel>
        <div className="mt-1 flex flex-col gap-1">
          {displayRows.length === 0 && <div className="text-[11px] text-muted-fg italic">{t('run.noInputs')}</div>}
          {displayRows.map((r) => (
            <InputRowView
              key={r.name}
              row={r}
              vertexName={r.kind === 'upstream' ? resolveVertexName(r.sourceVertexId) : undefined}
              onPillClick={canOpenUpstream ? onPillClick : undefined}
            />
          ))}
        </div>
      </section>

      {upstreamModal && (
        <OutputPreviewModal
          orgId={orgId}
          flowRunId={flowRunId}
          vertexId={upstreamModal.vertexId}
          displayName={upstreamModal.displayName}
          status={upstreamModal.status}
          portKey={upstreamModal.portKey}
          onClose={() => setUpstreamModal(null)}
        />
      )}

      {isBuilt && (
        <section>
          <SectionLabel>{t('run.output')}</SectionLabel>
          {outputSummary && (
            <div className="mt-1 text-[10px] text-muted-fg">
              {t('run.outputSummary', { keys: outputSummary.keys.join(', '), size: outputSummary.size })}
            </div>
          )}
          {!runEnded ? (
            <div className="mt-1 text-[11px] text-muted-fg">{t('run.outputAfterRun')}</div>
          ) : sizeUnderThreshold ? (
            outputQ.isLoading ? (
              <div className="mt-1 text-[11px] text-muted-fg">{t('run.loading')}</div>
            ) : outputQ.isError ? (
              <RetryRow message={t('run.failedOutput')} onRetry={() => void outputQ.refetch()} />
            ) : (
              outputQ.data && <div className="mt-1"><JsonTree value={outputQ.data.output} rootLabel="output" /></div>
            )
          ) : (
            <ManualLoadOutput orgId={orgId} flowRunId={flowRunId} vertexId={nodeId} status={status} />
          )}
        </section>
      )}
    </div>
  );
}

export function VertexStatusDot({ status }: { status: VertexStatus | string }) {
  const { t } = useTranslation(['canvas', ...RUN_FAILURE_NAMESPACES]);
  const color =
    status === 'built' ? 'bg-emerald-500' :
    status === 'failed' || status === 'failed-handled' ? 'bg-red-500' :
    status === 'building' ? 'bg-blue-500' :
    status === 'cancelled' ? 'bg-muted-fg' :
    // WEB-ARCH-002: dedicated color so a reused-from-prior-run vertex isn't
    // visually identical to a never-ran 'pending'/'skipped' vertex (the
    // shared 'bg-muted' fallback below). Cyan rather than building's blue-500
    // so the two remain distinguishable at a glance.
    status === 'cached' ? 'bg-cyan-500' :
    'bg-muted';
  // PATTERN-ENUMLABEL: never render the raw enum string — map through a
  // localized label. Color alone is insufficient; the label also carries it.
  const label = t(`run.status.${status}`, { defaultValue: status });
  return (
    <span className="inline-flex items-center gap-1 text-[10px] text-muted-fg" aria-label={label}>
      <span className={`inline-block h-2 w-2 rounded-full ${color}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[10px] uppercase tracking-wide text-muted-fg">{children}</div>;
}

function RetryRow({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation(['canvas', ...RUN_FAILURE_NAMESPACES]);
  return (
    <div role="alert" className="mt-1 flex items-center justify-between rounded bg-amber-50 p-2 text-[11px] text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <span>{message}</span>
      <CancelButton type="button" onClick={onRetry}>{t('run.retry')}</CancelButton>
    </div>
  );
}

function InputRowView({
  row,
  vertexName,
  onPillClick,
}: {
  row: InputRow;
  vertexName?: string;
  onPillClick?: (sourceVertexId: string, sourcePort: string) => void;
}) {
  const { t } = useTranslation(['canvas', ...RUN_FAILURE_NAMESPACES]);
  if (row.kind === 'secret-ref') {
    return (
      <div className="flex items-baseline gap-2 text-[11px]">
        <span className="text-muted-fg">{row.label}</span>
        <span className="rounded bg-yellow-100 text-yellow-900 px-1.5 py-0.5 text-[10px] font-mono dark:bg-yellow-950 dark:text-yellow-200">{t('run.secretRefBadge', { refId: row.refId })}</span>
      </div>
    );
  }
  if (row.kind === 'upstream') {
    const labelVertex = vertexName ?? row.sourceVertexId;
    const pillClass = 'rounded bg-blue-100 text-blue-900 px-1.5 py-0.5 text-[10px] font-mono dark:bg-blue-950 dark:text-blue-200';
    const pillContent = t('run.upstreamPill', { vertexId: labelVertex, port: row.sourcePort });
    const pillAriaLabel = t('run.upstreamPillAria', { vertexId: labelVertex, port: row.sourcePort });
    return (
      <div className="flex items-baseline gap-2 text-[11px]">
        <span className="text-muted-fg">{row.label}</span>
        {onPillClick ? (
          <SecondaryButton
            type="button"
            onClick={(e) => {
              // Stop propagation so xyflow doesn't treat this as a canvas
              // click and deselect the current node — which would unmount the
              // inspector panel and tear down the modal we just opened.
              e.stopPropagation();
              onPillClick(row.sourceVertexId, row.sourcePort);
            }}
            className={`${pillClass} hover:bg-blue-200 dark:hover:bg-blue-900 cursor-pointer`}
            aria-label={pillAriaLabel}
            data-testid={`upstream-pill-${row.name}`}
          >
            {pillContent}
          </SecondaryButton>
        ) : (
          <span className={pillClass}>{pillContent}</span>
        )}
      </div>
    );
  }
  return (
    <div className="flex items-baseline gap-2 text-[11px]">
      <span className="text-muted-fg">{row.label}</span>
      <span className="font-mono text-fg break-all">{row.display}</span>
    </div>
  );
}

function ManualLoadOutput(props: { orgId: string; flowRunId: string; vertexId: string; status: VertexStatus | undefined }) {
  const { t } = useTranslation(['canvas', ...RUN_FAILURE_NAMESPACES]);
  const [load, setLoad] = useState(false);
  const q = useVertexOutput({
    orgId: props.orgId,
    flowRunId: props.flowRunId,
    vertexId: props.vertexId,
    status: props.status,
    enabled: load,
  });
  if (!load) {
    return (
      <SecondaryButton
        type="button"
        onClick={() => setLoad(true)}
        className="mt-1"
      >
        {t('run.loadFull')}
      </SecondaryButton>
    );
  }
  if (q.isLoading) return <div className="mt-1 text-[11px] text-muted-fg">{t('run.loading')}</div>;
  if (q.isError) return <RetryRow message={t('run.failedOutput')} onRetry={() => void q.refetch()} />;
  return q.data ? <div className="mt-1"><JsonTree value={q.data.output} rootLabel="output" /></div> : null;
}
