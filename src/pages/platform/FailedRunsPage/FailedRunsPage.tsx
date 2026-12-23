import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useFailedRuns, type RunsWindow, type PlatformFailedRunRow } from '@/api/platform/useFailedRuns';
import {
  PageHeader,
  LoadingState,
  EmptyState,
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
import { LoadFailed, LoadMore, RefreshFailed } from '../queryStates';
import { formatDuration } from '@/lib/format/duration';

function formatRunDuration(startedAt: string, finishedAt: string | null): string {
  if (!finishedAt) return '—';
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (ms < 0) return '—';
  return formatDuration(ms);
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
        {formatRunDuration(row.startedAt, row.finishedAt)}
      </TableCell>
    </TableRow>
  );
}

export function FailedRunsPage() {
  const { t } = useTranslation('platform');
  const navigate = useNavigate();
  const [selectedWindow, setSelectedWindow] = useState<RunsWindow>('24h');
  const query = useFailedRuns({ window: selectedWindow });
  const { data, isLoading } = query;

  const rows = data?.pages.flatMap((p) => p.items) ?? [];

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

      <RefreshFailed query={query} />
      {isLoading ? (
        <LoadingState label={t('common.loading')} />
      ) : !data ? (
        <LoadFailed query={query} />
      ) : rows.length === 0 ? (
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

      <LoadMore query={query} />
    </div>
  );
}
