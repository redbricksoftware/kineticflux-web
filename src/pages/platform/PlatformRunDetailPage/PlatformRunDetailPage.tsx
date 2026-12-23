import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { usePlatformRun, type PlatformRunDetail } from '@/api/platform/usePlatformRun';
import { StatusBadge } from '@/components/runs/StatusBadge';
import { formatUsdMicros } from '@/lib/formatUsdMicros';
import { httpStatusOf } from '@/lib/httpError';
import {
  PageHeader,
  LoadingState,
  LoadFailed,
  EmptyState,
  AppLink,
  RefreshFailed,
} from '@/components/ui';

// ── Formatting helpers (same approach as FailedRunsPage) ─────────────────────

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDuration(startedAt: string | null, finishedAt: string | null): string {
  if (!startedAt || !finishedAt) return '—';
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

// ── Detail field row ─────────────────────────────────────────────────────────

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[180px_1fr] gap-2 border-b border-zinc-200 py-3 last:border-b-0 dark:border-white/10">
      <dt className="text-sm font-medium text-zinc-500">{label}</dt>
      <dd className="text-sm text-zinc-900 dark:text-zinc-100">{children}</dd>
    </div>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────

function RunDetailContent({ run }: { run: PlatformRunDetail }) {
  const { t } = useTranslation('platform');

  const shortRunId = run.flowRunId.slice(0, 8);
  const costDisplay = formatUsdMicros(run.totalCostMicros);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${run.flowName} · ${shortRunId}…`}
        description={
          <AppLink href={`/admin/organizations/${run.organizationId}`}>
            {run.organizationName}
            {run.externalOrgId ? ` (${run.externalOrgId})` : ''}
          </AppLink>
        }
      />

      <div className="rounded-lg border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
        <dl className="px-4">
          <DetailRow label={t('runDetail.status')}>
            <StatusBadge status={run.status} />
          </DetailRow>

          <DetailRow label={t('runDetail.triggeredBy')}>
            {run.triggeredBy}
          </DetailRow>

          <DetailRow label={t('runDetail.organization')}>
            <AppLink href={`/admin/organizations/${run.organizationId}`}>
              {run.organizationName}
            </AppLink>
            {run.externalOrgId && (
              <span className="ml-2 text-xs text-zinc-500">({run.externalOrgId})</span>
            )}
          </DetailRow>

          <DetailRow label={t('runDetail.flow')}>
            {run.flowName}
          </DetailRow>

          <DetailRow label={t('runDetail.flowRunId')}>
            <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs dark:bg-zinc-800">
              {run.flowRunId}
            </code>
          </DetailRow>

          <DetailRow label={t('runDetail.enqueuedAt')}>
            {formatWhen(run.enqueuedAt)}
          </DetailRow>

          <DetailRow label={t('runDetail.startedAt')}>
            {run.startedAt ? formatWhen(run.startedAt) : '—'}
          </DetailRow>

          <DetailRow label={t('runDetail.finishedAt')}>
            {run.finishedAt ? formatWhen(run.finishedAt) : '—'}
          </DetailRow>

          <DetailRow label={t('runDetail.duration')}>
            {formatDuration(run.startedAt, run.finishedAt)}
          </DetailRow>

          <DetailRow label={t('runDetail.attempt')}>
            {/* `maxRetries` counts all attempts, the first one included. */}
            {`${run.attempt} / ${run.maxRetries}`}
          </DetailRow>

          <DetailRow label={t('runDetail.cost')}>
            {/* totalCostMicros is a bigint-string from the wire; formatUsdMicros handles that */}
            {costDisplay}
          </DetailRow>

          {run.error && (run.error.type || run.error.message) ? (
            <>
              {run.error.type && (
                <DetailRow label={t('runDetail.errorType')}>
                  <code className="rounded bg-red-50 px-1 py-0.5 font-mono text-xs text-red-700 dark:bg-red-900/20 dark:text-red-400">
                    {run.error.type}
                  </code>
                </DetailRow>
              )}
              {run.error.message && (
                <DetailRow label={t('runDetail.errorMessage')}>
                  <span className="text-red-700 dark:text-red-400">{run.error.message}</span>
                </DetailRow>
              )}
            </>
          ) : null}
        </dl>
      </div>

      <div>
        <AppLink
          href={`/organizations/${run.organizationId}/runs/${run.flowRunId}/inspect`}
          className="text-sm"
        >
          {t('runDetail.openInspector')}
        </AppLink>
        <p className="mt-1 text-xs text-zinc-500">{t('runDetail.inspectorNote')}</p>
      </div>
    </div>
  );
}

export function PlatformRunDetailPage() {
  const { flowRunId } = useParams<{ flowRunId: string }>();
  const { t } = useTranslation('platform');
  const query = usePlatformRun(flowRunId);
  const { data, isLoading, isError, error } = query;

  if (isLoading) return <LoadingState label={t('common.loading')} />;

  if (isError && !data) {
    // Treat 404 as empty rather than a hard error
    const status = httpStatusOf(error);
    if (status === 404) {
      return <EmptyState title={t('runDetail.notFound')} description={flowRunId} />;
    }
    return <LoadFailed query={query} title={t('common.error')} />;
  }

  if (!data) return <EmptyState title={t('runDetail.notFound')} description={flowRunId} />;

  return (
    <div className="space-y-4">
      <RefreshFailed query={query} />
      <RunDetailContent run={data} />
    </div>
  );
}
