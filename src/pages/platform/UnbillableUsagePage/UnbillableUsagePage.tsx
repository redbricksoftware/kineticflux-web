import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DroppedLlmUsageAggregateRowDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import { useUnbillableUsage } from '@/api/platform/useUnbillableUsage';
import type { DroppedUsageSource } from '@/api/platform/useUnbillableUsage';
import type { RunsWindow } from '@/api/platform/useFailedRuns';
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
  LoadFailed,
  RefreshFailed,
} from '@/components/ui';

const WINDOW_HOURS: Record<RunsWindow, number> = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 };
const SOURCE_FILTER_OPTIONS: Array<DroppedUsageSource> = ['RUNNER_DROP', 'TOKEN_SVC_REJECT'];

function windowToRange(window: RunsWindow): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to.getTime() - WINDOW_HOURS[window] * 60 * 60 * 1000);
  return { from: from.toISOString(), to: to.toISOString() };
}

function rowKey(row: DroppedLlmUsageAggregateRowDTO): string {
  return `${row.organizationId}:${row.flowId ?? 'none'}:${row.componentType ?? 'none'}:${row.source}`;
}

interface UnbillableUsageRowProps {
  row: DroppedLlmUsageAggregateRowDTO;
}

function UnbillableUsageRow({ row }: UnbillableUsageRowProps) {
  const { t } = useTranslation('platform');
  return (
    <TableRow>
      <TableCell className="font-mono text-xs">{row.organizationId}</TableCell>
      <TableCell className="font-mono text-xs">{row.flowId ?? '—'}</TableCell>
      <TableCell>{row.componentType ?? '—'}</TableCell>
      <TableCell>{row.source ? t(`unbillableUsage.sourceFilter.${row.source}`) : '—'}</TableCell>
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
  const [source, setSource] = useState<DroppedUsageSource | ''>('');
  const { from, to } = useMemo(() => windowToRange(selectedWindow), [selectedWindow]);
  const query = useUnbillableUsage({ from, to, source: source || undefined });
  const rows = query.data;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('unbillableUsage.title')}
        actions={
          <div role="search" className="flex flex-wrap items-center gap-2">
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
            <Field className="w-56">
              <Label className="sr-only">{t('unbillableUsage.sourceLabel')}</Label>
              <Select value={source} onChange={(e) => setSource(e.target.value as DroppedUsageSource | '')} aria-label={t('unbillableUsage.sourceLabel')}>
                <option value="">{t('unbillableUsage.sourceFilter.all')}</option>
                {SOURCE_FILTER_OPTIONS.map((s) => (
                  <option key={s} value={s}>{t(`unbillableUsage.sourceFilter.${s}`)}</option>
                ))}
              </Select>
            </Field>
          </div>
        }
      />

      <RefreshFailed query={query} />
      {rows === undefined ? (
        query.isError ? <LoadFailed query={query} /> : <LoadingState label={t('common.loading')} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('unbillableUsage.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('unbillableUsage.col.org')}</TableHeader>
                <TableHeader>{t('unbillableUsage.col.flow')}</TableHeader>
                <TableHeader>{t('unbillableUsage.col.component')}</TableHeader>
                <TableHeader>{t('unbillableUsage.col.source')}</TableHeader>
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
