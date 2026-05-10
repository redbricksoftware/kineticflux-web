import { useParams } from 'react-router';
import { Link } from 'react-router';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { RunInspectHeader } from './RunInspectHeader';
import { RunInspectMeta } from './RunInspectMeta';
import { RunInspectCanvas } from './RunInspectCanvas';
import { useRunSnapshot } from './useRunSnapshot';

// ── Loading / error states ────────────────────────────────────────────────────

function LoadingState() {
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-muted-fg">Loading run…</p>
    </div>
  );
}

interface ErrorStateProps {
  orgId: string;
  statusCode?: number;
}

function ErrorState({ orgId: _orgId, statusCode }: ErrorStateProps) {
  if (statusCode === 403) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-muted-fg">You don&apos;t have access to this run.</p>
      </div>
    );
  }
  if (statusCode === 404) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <p className="text-sm text-muted-fg">Run not found.</p>
        <Link to={`/logs`} className="text-xs text-primary hover:underline">
          Back to logs
        </Link>
      </div>
    );
  }
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-red-500">Failed to load run snapshot.</p>
    </div>
  );
}

function EmptyGraphState() {
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-muted-fg">This run had no vertices to execute.</p>
    </div>
  );
}

// ── RunInspectPage ────────────────────────────────────────────────────────────

export function RunInspectPage() {
  const { orgId = '', flowRunId = '' } = useParams<{ orgId: string; flowRunId: string }>();

  const { flowRun, vertexResults, isLoading, error, truncated } = useRunSnapshot(orgId, flowRunId);

  if (isLoading) return <LoadingState />;

  if (error) {
    // Try to extract HTTP status from axios error shape
    const statusCode = (error as { response?: { status?: number } }).response?.status;
    return <ErrorState orgId={orgId} statusCode={statusCode} />;
  }

  if (!flowRun) return <ErrorState orgId={orgId} statusCode={404} />;

  const flowSnapshot = flowRun.flowSnapshot as FlowGraph | null | undefined;

  if (!flowSnapshot || !flowSnapshot.nodes || flowSnapshot.nodes.length === 0) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        <RunInspectHeader run={flowRun} flowName={flowRun.flowId} />
        <RunInspectMeta run={flowRun} />
        <EmptyGraphState />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <RunInspectHeader run={flowRun} flowName={flowRun.flowId} />
      <RunInspectMeta run={flowRun} />
      <div className="min-h-0 flex-1">
        <RunInspectCanvas
          flowSnapshot={flowSnapshot}
          vertexResults={vertexResults}
          truncated={truncated}
        />
      </div>
    </div>
  );
}
