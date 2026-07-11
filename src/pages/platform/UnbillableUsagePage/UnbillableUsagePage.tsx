import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DroppedLlmUsageAggregateRowDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import { useUnbillableUsage } from '@/api/platform/useUnbillableUsage';
import type { RunsWindow } from '@/api/platform/useFailedRuns';
import {
  PageHeader,
  LoadingState,
  ErrorState,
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

const WINDOW_HOURS: Record<RunsWindow, number> = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 };

function windowToRange(window: RunsWindow): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to.getTime() - WINDOW_HOURS[window] * 60 * 60 * 1000);
  return { from: from.toISOString(), to: to.toISOString() };
}

function rowKey(row: DroppedLlmUsageAggregateRowDTO): string {
  return `${row.organizationId}:${row.flowId ?? 'none'}:${row.componentType}`;
}

interface UnbillableUsageRowProps {
  row: DroppedLlmUsageAggregateRowDTO;
}

function UnbillableUsageRow({ row }: UnbillableUsageRowProps) {
  return (
    <TableRow>
      <TableCell className="font-mono text-xs">{row.organizationId}</TableCell>
      <TableCell className="font-mono text-xs">{row.flowId ?? '—'}</TableCell>
      <TableCell>{row.componentType}</TableCell>
      <TableCell className="tabular-nums text-right">{row.droppedCount.toLocaleString()}</TableCell>
      <TableCell className="tabular-nums text-right">
        {row.totalInputTokens.toLocaleString()} / {row.totalOutputTokens.toLocaleString()}
      </TableCell>
    </TableRow>
  );
}

export function UnbillableUsagePage() {
  const { t } = useTranslation('platform');
  const [selectedWindow, setSelectedWindow] = useState<RunsWindow>('24h');
  const { from, to } = useMemo(() => windowToRange(selectedWindow), [selectedWindow]);
  const { data, isLoading, isError } = useUnbillableUsage({ from, to });

  if (isLoading) return <LoadingState label={t('common.loading')} />;
  if (isError) return <ErrorState title={t('common.error')} />;

  const rows = data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('unbillableUsage.title')}
        actions={
          <Field className="w-40">
            <Label className="sr-only">{t('unbillableUsage.windowLabel')}</Label>
            <Select
              value={selectedWindow}
              onChange={(e) => setSelectedWindow(e.target.value as RunsWindow)}
              aria-label={t('unbillableUsage.windowLabel')}
            >
              <option value="24h">{t('dashboard.window.24h')}</option>
              <option value="7d">{t('dashboard.window.7d')}</option>
              <option value="30d">{t('dashboard.window.30d')}</option>
            </Select>
          </Field>
        }
      />

      {rows.length === 0 ? (
        <EmptyState title={t('unbillableUsage.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('unbillableUsage.col.org')}</TableHeader>
                <TableHeader>{t('unbillableUsage.col.flow')}</TableHeader>
                <TableHeader>{t('unbillableUsage.col.component')}</TableHeader>
                <TableHeader className="text-right">{t('unbillableUsage.col.count')}</TableHeader>
                <TableHeader className="text-right">{t('unbillableUsage.col.tokens')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <UnbillableUsageRow key={rowKey(row)} row={row} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
