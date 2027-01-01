import { useState, useCallback } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useListFlows } from '@/api/flows/useListFlows';
import { useFlow } from '@/api/flows/useFlow';
import { useFlowVersions } from '@/api/flows/useFlowVersions';
import { useTranslatedManifests } from '@/hooks/useTranslatedManifests';
import { LoadingState, ErrorState, AppLink, Banner, IconButton, RefreshFailed, SecondaryButton } from '@/components/ui';
import { RUN_FAILURE_NAMESPACES, runFailureOf } from '@/modals/shared/runErrors';
import { DiagnosisPanel } from '@/components/runs/DiagnosisPanel';
import { RunInspectHeader } from './RunInspectHeader';
import { RunChainStrip } from './RunChainStrip';
import { RunInspectMeta } from './RunInspectMeta';
import { RunInspectCanvas } from './RunInspectCanvas';
import { RunInProgressState } from './RunInProgressState';
import { RunSnapshotToolbar } from './RunSnapshotToolbar';
import { RunSnapshotInspectorPanel } from './RunSnapshotInspectorPanel';
import { LoopIterationDrawer } from './LoopIterationDrawer';
import { loopIdsOf, loopNameOfStep, namesOf, nameOfStep } from './loopNames';
import { useRunSnapshot, isTerminalRunStatus, iterationPathOf } from './useRunSnapshot';

const UNSUCCESSFUL: ReadonlySet<RunStatusENUM> = new Set([RunStatusENUM.FAILED, RunStatusENUM.TIMED_OUT]);
const EMPTY_FLOW_GRAPH: FlowGraph = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };

interface ErrorStatePageProps {
  statusCode?: number;
  /** For any other error than 403 and 404: those get the same answer again. */
  onRetry?: () => void;
}

function ErrorStatePage({ statusCode, onRetry }: ErrorStatePageProps) {
  const { t } = useTranslation('runs');
  if (statusCode === 403) {
    return (
      <div className="flex h-full items-center justify-center">
        <ErrorState title={t('inspect.noAccess')} />
      </div>
    );
  }
  if (statusCode === 404) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <ErrorState
          title={t('inspect.notFound')}
          action={<AppLink href="/logs">{t('inspect.backToLogs')}</AppLink>}
        />
      </div>
    );
  }
  return (
    <div className="flex h-full items-center justify-center">
      <ErrorState
        title={t('inspect.failedToLoadSnapshot')}
        action={<SecondaryButton type="button" onClick={onRetry}>{t('inspect.retry')}</SecondaryButton>}
      />
    </div>
  );
}

interface EmptyGraphStateProps {
  run: FlowRun;
}

function EmptyGraphState({ run }: EmptyGraphStateProps) {
  const { t } = useTranslation(RUN_FAILURE_NAMESPACES);

  // bug 1c: a FAILED run with an empty snapshot didn't fail because "there
  // was nothing to execute" — it failed BEFORE executing anything (e.g. the
  // published version was empty because the flow's steps only exist in an
  // unpublished draft). The old copy here ("no vertices to execute") read as
  // a neutral/expected state and hid the real reason.
  const failure = UNSUCCESSFUL.has(run.status) ? runFailureOf(run.error, t) : null;
  if (failure) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 px-6">
        <p className="text-sm text-muted-fg">{t('inspect.failedNoVertices')}</p>
        <p className="max-w-md text-center text-xs text-destructive">{failure.text}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-muted-fg">{t('inspect.noVertices')}</p>
    </div>
  );
}

export function RunInspectPage() {
  const { orgId = '', flowRunId = '' } = useParams<{ orgId: string; flowRunId: string }>();
  const { t } = useTranslation(RUN_FAILURE_NAMESPACES);

  const manifests = useTranslatedManifests();

  const [selectedVertexId, setSelectedVertexId] = useState<string | null>(null);
  // WEB-BUG-008: which loop iteration's row was clicked. Non-loop vertices
  // have exactly one FlowRunVertexResultDTO per vertexId, so this stays null
  // for them; loop-body vertices have one result PER ITERATION sharing the
  // same vertexId, so a plain vertexId lookup resolves to whichever result
  // the API returns first, not the one the user clicked.
  const [selectedIterationIndex, setSelectedIterationIndex] = useState<number | null>(null);
  // R2: the exact iteration path of the clicked row. `selectedIterationIndex`
  // cannot identify one on its own once loops nest — every iteration of an
  // inner loop reports the same innermost index, so the index matches several
  // rows. Null for non-loop vertices and for rows from a server predating the
  // field, where the index alone is still unambiguous.
  const [selectedIterationPath, setSelectedIterationPath] = useState<string | null>(null);
  const [inspectingLoop, setInspectingLoop] = useState<string | null>(null);
  const [incompleteBannerDismissed, setIncompleteBannerDismissed] = useState(false);
  const [pendingSyncBannerDismissed, setPendingSyncBannerDismissed] = useState(false);
  const { flowRun, vertexResults, isLoading, error, isRefreshError, isFetching, truncated, incomplete, pendingSync, capped, refetch } =
    useRunSnapshot(orgId, flowRunId);
  const { data: flows } = useListFlows(orgId);
  const { data: flowDetail } = useFlow(orgId, flowRun?.flowId ?? '');
  const { data: versionsData } = useFlowVersions(orgId, flowRun?.flowId ?? '');

  // Must be declared before early returns to obey the Rules of Hooks.
  // When the clicked vertexId has loop-body iteration data, open the
  // LoopIterationDrawer instead of the flat vertex inspector panel.
  const handleInspect = useCallback(
    (vertexId: string) => {
      const hasLoopIterations = vertexResults.some((r) => r.loopVertexId === vertexId);
      if (hasLoopIterations) {
        setInspectingLoop(vertexId);
        setSelectedVertexId(null);
        setSelectedIterationIndex(null);
        setSelectedIterationPath(null);
      } else {
        setSelectedVertexId(vertexId);
        setSelectedIterationIndex(null);
        setSelectedIterationPath(null);
        setInspectingLoop(null);
      }
    },
    [vertexResults],
  );

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingState label={t('inspect.loadingRun')} />
      </div>
    );
  }

  if (error) {
    const statusCode = (error as { response?: { status?: number } }).response?.status;
    return <ErrorStatePage statusCode={statusCode} onRetry={() => void refetch()} />;
  }

  if (!flowRun) return <ErrorStatePage statusCode={404} />;

  const matchedFlow = flows?.find((f) => f.flowId === flowRun.flowId);
  const flowDeleted = flows !== undefined && matchedFlow === undefined;
  const flowName = matchedFlow?.name ?? flowRun.flowId;

  // WEB-ARCH-003: flowVersionNumber is now a declared field on FlowRun (shared-dto),
  // populated by svc's run-detail query from the joined flowVersion relation — no
  // structural cast needed.
  const flowVersionNumber = flowRun.flowVersionNumber;
  const flowVersionId = flowRun?.flowVersionId ?? undefined;

  const allVersions = versionsData?.pages?.flatMap((p) => p.items) ?? [];
  const currentPublishedVersionNumber = flowDetail?.publishedVersionId
    ? allVersions.find((v) => v.flowVersionId === flowDetail.publishedVersionId)?.versionNumber ?? null
    : null;
  const rerunVersionInfo = {
    runVersionNumber: flowVersionNumber ?? null,
    publishedVersionNumber: currentPublishedVersionNumber,
    isDraftRun: Boolean(flowVersionId && flowVersionId !== flowDetail?.publishedVersionId),
  };

  const refreshFailed = <RefreshFailed query={{ data: flowRun, isError: isRefreshError, isFetching, refetch }} />;

  if (!isTerminalRunStatus(flowRun.status)) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        {refreshFailed}
        <RunInspectHeader
          run={flowRun}
          orgId={orgId}
          flowName={flowName}
          flowDeleted={flowDeleted}
          versionInfo={rerunVersionInfo}
          onCancelRequested={() => void refetch()}
        />
        <RunChainStrip orgId={orgId} run={flowRun} />
        <RunInProgressState flowRun={flowRun} manifests={manifests} onRefresh={() => void refetch()} />
      </div>
    );
  }

  const flowSnapshot = flowRun.flowSnapshot as FlowGraph | null | undefined;

  if (!flowSnapshot || !flowSnapshot.nodes || flowSnapshot.nodes.length === 0) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        {refreshFailed}
        <RunInspectHeader
          run={flowRun}
          orgId={orgId}
          flowName={flowName}
          flowDeleted={flowDeleted}
          versionInfo={rerunVersionInfo}
        />
        <RunChainStrip orgId={orgId} run={flowRun} />
        <RunSnapshotToolbar
          orgId={orgId}
          flowId={flowRun.flowId}
          flowName={flowName}
          flowDeleted={flowDeleted}
          flowDataForEstimate={EMPTY_FLOW_GRAPH}
          publishedVersionId={flowDetail?.publishedVersionId ?? null}
          draftVersionId={flowDetail?.draftVersionId ?? null}
          hasCostBearing={false}
          activeVersionId={flowVersionId}
        />
        <RunInspectMeta
          orgId={orgId}
          run={flowRun}
          flowVersionNumber={flowVersionNumber}
          currentPublishedVersionNumber={currentPublishedVersionNumber}
          flowDeleted={flowDeleted}
        />
        <EmptyGraphState run={flowRun} />
      </div>
    );
  }

  // WEB-BUG-008: resolve by vertexId AND iteration when a specific iteration
  // was clicked (loop-body vertices have one result per iteration sharing the
  // same vertexId) — a plain vertexId .find() opened on whichever iteration the
  // API happened to return first.
  //
  // R2: match on the PATH first. Under nested loops several rows share an
  // `iterationIndex`, so the index-only predicate re-introduced exactly the bug
  // WEB-BUG-008 fixed — it matches multiple rows and `.find()` takes whichever
  // comes first. Fall back to the index when no path was captured (non-loop
  // vertices, or rows from a server predating the field), which is unambiguous.
  const selectedVertexResult = selectedVertexId
    ? vertexResults.find((r) => {
        if (r.vertexId !== selectedVertexId) return false;
        if (selectedIterationPath !== null) return iterationPathOf(r) === selectedIterationPath;
        return selectedIterationIndex === null || r.iterationIndex === selectedIterationIndex;
      }) ?? null
    : null;
  const selectedVertexNode = selectedVertexId
    ? flowSnapshot.nodes.find((n) => n.id === selectedVertexId)
    : undefined;
  const selectedDisplayName = selectedVertexId ? nameOfStep(flowSnapshot.nodes, selectedVertexId, manifests) : '';

  const failure = UNSUCCESSFUL.has(flowRun.status) ? runFailureOf(flowRun.error, t, flowSnapshot.nodes, [...manifests.values()]) : null;
  // A step that failed says why itself, if its result has arrived.
  const failureOfRun = failure && !vertexResults.some((r) => r.vertexId === failure.vertexId && r.error) ? failure : null;
  const inspectingLoopDisplayName = inspectingLoop
    ? namesOf(flowSnapshot.nodes, loopIdsOf(vertexResults), manifests).get(inspectingLoop) ?? inspectingLoop
    : '';

  const namesInLoop = namesOf(
    flowSnapshot.nodes,
    vertexResults.filter((r) => r.loopVertexId === inspectingLoop).map((r) => r.vertexId),
    manifests,
  );

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {refreshFailed}
      <RunInspectHeader
        run={flowRun}
        orgId={orgId}
        flowName={flowName}
        flowDeleted={flowDeleted}
        versionInfo={rerunVersionInfo}
      />
      <RunChainStrip orgId={orgId} run={flowRun} />
      <RunSnapshotToolbar
        orgId={orgId}
        flowId={flowRun.flowId}
        flowName={flowName}
        flowDeleted={flowDeleted}
        flowDataForEstimate={flowSnapshot}
        publishedVersionId={flowDetail?.publishedVersionId ?? null}
        draftVersionId={flowDetail?.draftVersionId ?? null}
        hasCostBearing={true}
        activeVersionId={flowVersionId}
      />
      <RunInspectMeta
        orgId={orgId}
        run={flowRun}
        flowVersionNumber={flowVersionNumber}
        currentPublishedVersionNumber={currentPublishedVersionNumber}
        flowDeleted={flowDeleted}
      />
      {failureOfRun && (
        <Banner intent="danger" role="alert" className="mx-4 mt-2">
          <p>{failureOfRun.text}</p>
          {failureOfRun.details.length > 0 && (
            <ul className="mt-1 list-disc pl-4">
              {failureOfRun.details.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          )}
        </Banner>
      )}
      {UNSUCCESSFUL.has(flowRun.status) && <DiagnosisPanel orgId={orgId} flowRunId={flowRun.flowRunId} />}
      {/* BUG-QA-5 follow-up: a pendingEventSync stub row means svc hasn't yet
          persisted this vertex's real status — the run may already have
          finished successfully. Neutral/self-healing, distinct from the
          `incomplete` (worker-interrupted) banner below; useVertexResults
          keeps polling while this is true so it clears on its own. */}
      {pendingSync && !pendingSyncBannerDismissed && (
        <Banner
          intent="info"
          role="status"
          className="mx-4 mt-2 flex items-start justify-between gap-3"
        >
          <span>{t('inspect.pendingEventSyncBanner')}</span>
          <IconButton
            aria-label={t('inspect.incompleteBannerDismiss')}
            onClick={() => setPendingSyncBannerDismissed(true)}
            className="shrink-0"
          >
            <X data-slot="icon" size={14} />
          </IconButton>
        </Banner>
      )}
      {/* VERTEXFIX Task 4: run is terminal but at least one deduped vertex
          row is still non-terminal (worker interrupted, or a legacy
          duplicate-row bug left a stale BUILDING stub). Dismissible —
          purely informational, doesn't block inspecting what DID report. */}
      {incomplete && !incompleteBannerDismissed && (
        <Banner
          intent="warning"
          role="status"
          className="mx-4 mt-2 flex items-start justify-between gap-3"
        >
          <span>{t('inspect.incompleteBanner')}</span>
          <IconButton
            aria-label={t('inspect.incompleteBannerDismiss')}
            onClick={() => setIncompleteBannerDismissed(true)}
            className="shrink-0"
          >
            <X data-slot="icon" size={14} />
          </IconButton>
        </Banner>
      )}
      {capped && (
        <Banner intent="warning" role="status" className="mx-4 mt-2">
          {t('inspect.cappedBanner', { count: vertexResults.length })}
        </Banner>
      )}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative min-w-0 flex-1">
          <RunInspectCanvas
            flowSnapshot={flowSnapshot}
            vertexResults={vertexResults}
            truncated={truncated}
            capped={capped}
            selectedVertexId={selectedVertexId ?? inspectingLoop}
            onInspect={handleInspect}
          />
        </div>
        {selectedVertexResult && (
          <RunSnapshotInspectorPanel
            // Remount on iteration change so the panel's own selector state
            // reseeds. The path is part of the key: two nested iterations share
            // an index, so without it the panel would keep the previous
            // iteration's state when the user switches between them.
            key={`${selectedVertexId}:${selectedIterationIndex ?? ''}:${selectedIterationPath ?? ''}`}
            orgId={orgId}
            flowRunId={flowRun.flowRunId}
            vertexResult={selectedVertexResult}
            vertexResults={vertexResults}
            displayName={selectedDisplayName}
            loopName={loopNameOfStep(flowSnapshot.nodes, vertexResults, selectedVertexResult, manifests)}
            vertexNodeData={selectedVertexNode?.data as Record<string, unknown> | undefined}
            onClose={() => setSelectedVertexId(null)}
          />
        )}
        {inspectingLoop && (
          <LoopIterationDrawer
            loopVertexId={inspectingLoop}
            displayName={inspectingLoopDisplayName}
            nameOf={(id) => namesInLoop.get(id) ?? id}
            vertexResults={vertexResults}
            onSelectVertex={(selection) => {
              setSelectedVertexId(selection.vertexId);
              setSelectedIterationIndex(selection.iterationIndex);
              setSelectedIterationPath(selection.loopIterationPath);
              setInspectingLoop(null);
            }}
            onClose={() => setInspectingLoop(null)}
          />
        )}
      </div>
    </div>
  );
}
