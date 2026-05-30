import { useState, useCallback } from 'react';
import { useParams, Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { useListFlows } from '@/api/flows/useListFlows';
import { useFlow } from '@/api/flows/useFlow';
import { useFlowVersions } from '@/api/flows/useFlowVersions';
import { RunInspectHeader } from './RunInspectHeader';
import { RunInspectMeta } from './RunInspectMeta';
import { RunInspectCanvas } from './RunInspectCanvas';
import { RunInProgressState } from './RunInProgressState';
import { RunSnapshotToolbar } from './RunSnapshotToolbar';
import { RunSnapshotInspectorPanel } from './RunSnapshotInspectorPanel';
import { LoopIterationDrawer } from './LoopIterationDrawer';
import { useRunSnapshot, isTerminalRunStatus } from './useRunSnapshot';

const EMPTY_FLOW_GRAPH: FlowGraph = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };

function LoadingState() {
  const { t } = useTranslation('runs');
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-muted-fg">{t('inspect.loadingRun')}</p>
    </div>
  );
}

interface ErrorStateProps {
  orgId: string;
  statusCode?: number;
}

function ErrorState({ orgId: _orgId, statusCode }: ErrorStateProps) {
  const { t } = useTranslation('runs');
  if (statusCode === 403) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-muted-fg">{t('inspect.noAccess')}</p>
      </div>
    );
  }
  if (statusCode === 404) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <p className="text-sm text-muted-fg">{t('inspect.notFound')}</p>
        <Link to={`/logs`} className="text-xs text-primary hover:underline">
          {t('inspect.backToLogs')}
        </Link>
      </div>
    );
  }
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-red-500">{t('inspect.failedToLoadSnapshot')}</p>
    </div>
  );
}

function EmptyGraphState() {
  const { t } = useTranslation('runs');
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-muted-fg">{t('inspect.noVertices')}</p>
    </div>
  );
}

export function RunInspectPage() {
  const { orgId = '', flowRunId = '' } = useParams<{ orgId: string; flowRunId: string }>();

  const [selectedVertexId, setSelectedVertexId] = useState<string | null>(null);
  const [inspectingLoop, setInspectingLoop] = useState<string | null>(null);
  const { flowRun, vertexResults, isLoading, error, truncated, refetch } = useRunSnapshot(orgId, flowRunId);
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
      } else {
        setSelectedVertexId(vertexId);
        setInspectingLoop(null);
      }
    },
    [vertexResults],
  );

  if (isLoading) return <LoadingState />;

  if (error) {
    const statusCode = (error as { response?: { status?: number } }).response?.status;
    return <ErrorState orgId={orgId} statusCode={statusCode} />;
  }

  if (!flowRun) return <ErrorState orgId={orgId} statusCode={404} />;

  const matchedFlow = flows?.find((f) => f.flowId === flowRun.flowId);
  const flowDeleted = flows !== undefined && matchedFlow === undefined;
  const flowName = matchedFlow?.name ?? flowRun.flowId;

  // flowVersionNumber is not on the FlowRun DTO type; read it defensively as an
  // optional field rather than widening the whole object to `any`.
  const flowVersionNumber = (flowRun as { flowVersionNumber?: number })
    .flowVersionNumber;
  const flowVersionId = flowRun?.flowVersionId ?? undefined;

  const allVersions = versionsData?.pages?.flatMap((p) => p.items) ?? [];
  const currentPublishedVersionNumber = flowDetail?.publishedVersionId
    ? allVersions.find((v) => v.flowVersionId === flowDetail.publishedVersionId)?.versionNumber ?? null
    : null;

  if (!isTerminalRunStatus(flowRun.status)) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        <RunInspectHeader run={flowRun} orgId={orgId} flowName={flowName} flowDeleted={flowDeleted} />
        <RunInProgressState flowRun={flowRun} onRefresh={() => void refetch()} />
      </div>
    );
  }

  const flowSnapshot = flowRun.flowSnapshot as FlowGraph | null | undefined;

  if (!flowSnapshot || !flowSnapshot.nodes || flowSnapshot.nodes.length === 0) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        <RunInspectHeader run={flowRun} orgId={orgId} flowName={flowName} flowDeleted={flowDeleted} />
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
          run={flowRun}
          flowVersionNumber={flowVersionNumber}
          currentPublishedVersionNumber={currentPublishedVersionNumber}
          flowDeleted={flowDeleted}
        />
        <EmptyGraphState />
      </div>
    );
  }

  const selectedVertexResult = selectedVertexId
    ? vertexResults.find((r) => r.vertexId === selectedVertexId) ?? null
    : null;
  const selectedDisplayName = selectedVertexId
    ? (flowSnapshot.nodes.find((n) => n.id === selectedVertexId)?.data as { componentId?: string } | undefined)
        ?.componentId ?? selectedVertexId
    : '';

  const inspectingLoopDisplayName = inspectingLoop
    ? (flowSnapshot.nodes.find((n) => n.id === inspectingLoop)?.data as { componentId?: string } | undefined)
        ?.componentId ?? inspectingLoop
    : '';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <RunInspectHeader run={flowRun} orgId={orgId} flowName={flowName} flowDeleted={flowDeleted} />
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
        run={flowRun}
        flowVersionNumber={flowVersionNumber}
        currentPublishedVersionNumber={currentPublishedVersionNumber}
        flowDeleted={flowDeleted}
      />
      <div className="relative min-h-0 flex-1">
        <RunInspectCanvas
          flowSnapshot={flowSnapshot}
          vertexResults={vertexResults}
          truncated={truncated}
          onInspect={handleInspect}
        />
        {selectedVertexResult && (
          <RunSnapshotInspectorPanel
            orgId={orgId}
            flowRunId={flowRun.flowRunId}
            vertexResult={selectedVertexResult}
            displayName={selectedDisplayName}
            onClose={() => setSelectedVertexId(null)}
          />
        )}
        {inspectingLoop && (
          <LoopIterationDrawer
            loopVertexId={inspectingLoop}
            displayName={inspectingLoopDisplayName}
            vertexResults={vertexResults}
            onSelectVertex={(vertexId) => {
              setSelectedVertexId(vertexId);
              setInspectingLoop(null);
            }}
            onClose={() => setInspectingLoop(null)}
          />
        )}
      </div>
    </div>
  );
}
