import { useParams } from 'react-router';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { RunInspectHeader } from './RunInspectHeader';
import { RunInspectMeta } from './RunInspectMeta';
import { RunInspectCanvas } from './RunInspectCanvas';
import { useRunSnapshot } from './useRunSnapshot';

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

  const { flowRun, vertexResults, isLoading, error, truncated } = useRunSnapshot(orgId, flowRunId);

  if (isLoading) return <LoadingState />;

  if (error) {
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
