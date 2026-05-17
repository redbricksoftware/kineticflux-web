import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useFailedRuns, type RunsWindow, type PlatformFailedRunRow } from '@/api/platform/useFailedRuns';

function formatDuration(startedAt: string, finishedAt: string | null): string {
  if (!finishedAt) return '—';
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface FailedRunRowProps {
  row: PlatformFailedRunRow;
  onClick: () => void;
}

function FailedRunRow({ row, onClick }: FailedRunRowProps) {
  const { t } = useTranslation('platform');
  return (
    <tr
      className="cursor-pointer border-b last:border-0 hover:bg-muted/30"
      onClick={onClick}
      tabIndex={0}
      role="button"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <td className="px-4 py-2 tabular-nums text-muted-foreground whitespace-nowrap">
        {formatWhen(row.startedAt)}
      </td>
      <td className="px-4 py-2">
        <span className="font-medium">{row.organizationName}</span>
        {row.externalOrgId && (
          <span className="ml-2 text-xs text-muted-foreground">({row.externalOrgId})</span>
        )}
      </td>
      <td className="px-4 py-2">{row.flowName}</td>
      <td
        className="max-w-[420px] truncate px-4 py-2 text-red-700"
        title={row.error?.message ?? ''}
      >
        {row.error?.message ?? (
          <span className="text-gray-400">{t('failedRunsV2.noErrorMessage')}</span>
        )}
      </td>
      <td className="px-4 py-2 tabular-nums text-right">
        {formatDuration(row.startedAt, row.finishedAt)}
      </td>
    </tr>
  );
}

export function FailedRunsPage() {
  const { t } = useTranslation('platform');
  const navigate = useNavigate();
  const [selectedWindow, setSelectedWindow] = useState<RunsWindow>('24h');
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useFailedRuns({ window: selectedWindow });

  const rows = data?.pages.flatMap((p) => p.items) ?? [];

  if (isLoading) return <div className="text-sm text-muted-foreground">{t('common.loading')}</div>;
  if (isError) return <div className="text-sm text-red-600">{t('common.error')}</div>;

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('failedRuns.title')}</h1>
        <select
          value={selectedWindow}
          onChange={(e) => setSelectedWindow(e.target.value as RunsWindow)}
          className="rounded border px-2 py-1 text-sm"
          aria-label={t('failedRuns.title')}
        >
          <option value="24h">{t('dashboard.window.24h')}</option>
          <option value="7d">{t('dashboard.window.7d')}</option>
          <option value="30d">{t('dashboard.window.30d')}</option>
        </select>
      </header>

      {rows.length === 0 ? (
        <div className="text-sm text-muted-foreground">{t('failedRuns.empty')}</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 font-medium">{t('failedRuns.row.ranAt')}</th>
                <th className="px-4 py-2 font-medium">{t('flows.filter.org')}</th>
                <th className="px-4 py-2 font-medium">{t('nav.flows')}</th>
                <th className="px-4 py-2 font-medium">{t('failedRunsV2.errorColumn')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('failedRuns.row.duration')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <FailedRunRow
                  key={row.flowRunId}
                  row={row}
                  onClick={() =>
                    navigate(
                      `/organizations/${row.organizationId}/runs/${row.flowRunId}/inspect`,
                    )
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasNextPage && (
        <button
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className="rounded border px-3 py-1 text-sm disabled:opacity-50"
        >
          {isFetchingNextPage ? t('common.loading') : t('common.loadMore')}
        </button>
      )}
    </div>
  );
}
