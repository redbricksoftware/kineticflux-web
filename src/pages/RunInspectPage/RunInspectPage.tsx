import { useState } from 'react';
import { useParams, Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { useListFlows } from '@/api/flows/useListFlows';
import { RunInspectHeader } from './RunInspectHeader';
import { RunInspectMeta } from './RunInspectMeta';
import { RunInspectCanvas } from './RunInspectCanvas';
import { RunInProgressState } from './RunInProgressState';
import { RunSnapshotToolbar } from './RunSnapshotToolbar';
import { RunSnapshotInspectorPanel } from './RunSnapshotInspectorPanel';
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
  const { flowRun, vertexResults, isLoading, error, truncated, refetch } = useRunSnapshot(orgId, flowRunId);
  const { data: flows } = useListFlows(orgId);

  if (isLoading) return <LoadingState />;

  if (error) {
    const statusCode = (error as { response?: { status?: number } }).response?.status;
    return <ErrorState orgId={orgId} statusCode={statusCode} />;
  }

  if (!flowRun) return <ErrorState orgId={orgId} statusCode={404} />;

  // In-progress: show progress state until run reaches terminal status
  if (!isTerminalRunStatus(flowRun.status)) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        <RunInspectHeader run={flowRun} flowName={flowRun.flowId} />
        <RunInProgressState flowRun={flowRun} onRefresh={() => void refetch()} />
      </div>
    );
  }

  const matchedFlow = flows?.find((f) => f.flowId === flowRun.flowId);
  const flowDeleted = flows !== undefined && matchedFlow === undefined;
  const flowName = matchedFlow?.name ?? flowRun.flowId;
  const flowSnapshot = flowRun.flowSnapshot as FlowGraph | null | undefined;

  if (!flowSnapshot || !flowSnapshot.nodes || flowSnapshot.nodes.length === 0) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        <RunInspectHeader run={flowRun} flowName={flowName} flowDeleted={flowDeleted} />
        <RunSnapshotToolbar
          orgId={orgId}
          flowId={flowRun.flowId}
          flowName={flowName}
          flowDeleted={flowDeleted}
          flowDataForEstimate={EMPTY_FLOW_GRAPH}
          publishedVersionId={null}
          draftVersionId={null}
          hasCostBearing={false}
        />
        <RunInspectMeta run={flowRun} />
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

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <RunInspectHeader run={flowRun} flowName={flowName} flowDeleted={flowDeleted} />
      <RunSnapshotToolbar
        orgId={orgId}
        flowId={flowRun.flowId}
        flowName={flowName}
        flowDeleted={flowDeleted}
        flowDataForEstimate={flowSnapshot}
        publishedVersionId={null}
        draftVersionId={null}
        hasCostBearing={true}
      />
      <RunInspectMeta run={flowRun} />
      <div className="relative min-h-0 flex-1">
        <RunInspectCanvas
          flowSnapshot={flowSnapshot}
          vertexResults={vertexResults}
          truncated={truncated}
          onInspect={setSelectedVertexId}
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
      </div>
    </div>
  );
}
