import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useFailedRuns, type RunsWindow, type PlatformFailedRunRow } from '@/api/platform/useFailedRuns';
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  SecondaryButton,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  Select,
  Field,
  Label,
} from '@/components/ui';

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
    <TableRow
      className="cursor-pointer"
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
      <TableCell className="tabular-nums whitespace-nowrap">
        {formatWhen(row.startedAt)}
      </TableCell>
      <TableCell>
        <span className="font-medium">{row.organizationName}</span>
        {row.externalOrgId && (
          <span className="ml-2 text-xs text-zinc-500">({row.externalOrgId})</span>
        )}
      </TableCell>
      <TableCell>{row.flowName}</TableCell>
      <TableCell
        className="max-w-[420px] truncate text-red-700 dark:text-red-400"
        title={row.error?.message ?? ''}
      >
        {row.error?.message ?? (
          <span className="text-zinc-400">{t('failedRunsV2.noErrorMessage')}</span>
        )}
      </TableCell>
      <TableCell className="tabular-nums text-right">
        {formatDuration(row.startedAt, row.finishedAt)}
      </TableCell>
    </TableRow>
  );
}

export function FailedRunsPage() {
  const { t } = useTranslation('platform');
  const navigate = useNavigate();
  const [selectedWindow, setSelectedWindow] = useState<RunsWindow>('24h');
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useFailedRuns({ window: selectedWindow });

  const rows = data?.pages.flatMap((p) => p.items) ?? [];

  if (isLoading) return <LoadingState label={t('common.loading')} />;
  if (isError) return <ErrorState title={t('common.error')} />;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('failedRuns.title')}
        actions={
          <Field className="w-40">
            <Label className="sr-only">{t('failedRuns.title')}</Label>
            <Select
              value={selectedWindow}
              onChange={(e) => setSelectedWindow(e.target.value as RunsWindow)}
              aria-label={t('failedRuns.title')}
            >
              <option value="24h">{t('dashboard.window.24h')}</option>
              <option value="7d">{t('dashboard.window.7d')}</option>
              <option value="30d">{t('dashboard.window.30d')}</option>
            </Select>
          </Field>
        }
      />

      {rows.length === 0 ? (
        <EmptyState title={t('failedRuns.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('failedRuns.row.ranAt')}</TableHeader>
                <TableHeader>{t('flows.filter.org')}</TableHeader>
                <TableHeader>{t('nav.flows')}</TableHeader>
                <TableHeader>{t('failedRunsV2.errorColumn')}</TableHeader>
                <TableHeader className="text-right">{t('failedRuns.row.duration')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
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
            </TableBody>
          </Table>
        </div>
      )}

      {hasNextPage && (
        <SecondaryButton
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
        >
          {isFetchingNextPage ? t('common.loading') : t('common.loadMore')}
        </SecondaryButton>
      )}
    </div>
  );
}
