import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Search, Download, X, Clock, ChevronUp, ChevronDown, ExternalLink,
} from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useListRuns } from '@/api/runs/useListRuns';
import { useListFlows } from '@/api/flows/useListFlows';
import { useFlowFilterOptions } from '@/api/flows/useFlowFilterOptions';
import { CancelRunModal } from '@/modals/CancelRunModal/CancelRunModal';
import { StatusBadge, STATUS_STYLES, useStatusLabels } from '@/components/runs/StatusBadge';
import { cn } from '@/lib/utils';

const CANCELLABLE_STATUSES: ReadonlySet<RunStatusENUM> = new Set([RunStatusENUM.QUEUED, RunStatusENUM.RUNNING]);

function parseStatusParam(raw: string | null): Set<RunStatusENUM> {
  if (!raw) return new Set();
  const valid = new Set(Object.values(RunStatusENUM));
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean) as RunStatusENUM[];
  return new Set(parts.filter((p) => valid.has(p)));
}

function flowHue(flowId: string): number {
  let hash = 0;
  for (let i = 0; i < flowId.length; i++) {
    hash = (hash * 31 + flowId.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

function relativeTime(date: Date | string | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  const diffMs = Date.now() - d.getTime();
  const diffS = Math.floor(diffMs / 1000);
  if (diffS < 60) return `${diffS}s ago`;
  const diffM = Math.floor(diffS / 60);
  if (diffM < 60) return `${diffM}m ago`;
  const diffH = Math.floor(diffM / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return d.toLocaleDateString();
}

function absoluteTime(date: Date | string | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleString();
}

function durationLabel(run: FlowRun): string {
  if (!run.startedAt) return '—';
  const end = run.finishedAt ? new Date(run.finishedAt) : new Date();
  const s = (end.getTime() - new Date(run.startedAt).getTime()) / 1000;
  return `${s.toFixed(1)}s`;
}

function useTriggerLabels(): Record<RunTriggerENUM, string> {
  const { t } = useTranslation('runs');
  return {
    [RunTriggerENUM.WEBHOOK]:       t('trigger.webhook'),
    [RunTriggerENUM.API]:           t('trigger.api'),
    [RunTriggerENUM.SCHEDULE]:      t('trigger.scheduled'),
    [RunTriggerENUM.MANUAL_UI]:     t('trigger.manual'),
    [RunTriggerENUM.MANUAL_RERUN]:  t('trigger.manualRerun'),
    [RunTriggerENUM.MCP]:           t('trigger.mcp'),
    [RunTriggerENUM.TEMPLATE_TEST]: t('trigger.templateTest'),
  };
}

const TRIGGER_STYLES: Record<RunTriggerENUM, string> = {
  [RunTriggerENUM.WEBHOOK]:      'bg-cyan-100   text-cyan-700   dark:bg-cyan-900/40   dark:text-cyan-300',
  [RunTriggerENUM.API]:          'bg-blue-100   text-blue-700   dark:bg-blue-900/40   dark:text-blue-300',
  [RunTriggerENUM.SCHEDULE]:     'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  [RunTriggerENUM.MANUAL_UI]:    'bg-zinc-100   text-zinc-600   dark:bg-zinc-800      dark:text-zinc-400',
  [RunTriggerENUM.MANUAL_RERUN]:   'bg-zinc-100   text-zinc-600   dark:bg-zinc-800      dark:text-zinc-400',
  [RunTriggerENUM.MCP]:            'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  [RunTriggerENUM.TEMPLATE_TEST]:  'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
};

function TriggerBadge({ trigger }: { trigger: RunTriggerENUM }) {
  const labels = useTriggerLabels();
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', TRIGGER_STYLES[trigger])}>
      {labels[trigger]}
    </span>
  );
}

interface RunDetailPanelProps {
  run: FlowRun;
  flowName: string;
  flowIsDeleted: boolean;
  onClose: () => void;
}

function RunDetailPanel({ run, flowName, flowIsDeleted, onClose }: RunDetailPanelProps) {
  const { t } = useTranslation(['runs', 'common']);
  const statusLabels = useStatusLabels();
  const triggerLabels = useTriggerLabels();

  const rows: { label: string; value: string }[] = [
    { label: t('runs:inspect.meta.runId'),     value: run.flowRunId },
    { label: t('runs:inspect.meta.flow'),      value: flowName },
    { label: t('runs:inspect.meta.status'),    value: statusLabels[run.status] },
    { label: t('runs:list.column.trigger'),    value: triggerLabels[run.triggeredBy] },
    { label: t('runs:list.column.startedAt'),  value: absoluteTime(run.enqueuedAt) },
    { label: t('runs:inspect.meta.startedAt'), value: absoluteTime(run.startedAt) },
    { label: t('runs:inspect.meta.completedAt'), value: absoluteTime(run.finishedAt) },
    { label: t('runs:inspect.meta.duration'),  value: durationLabel(run) },
  ];

  return (
    <aside className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-l border-border bg-card-bg p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-fg">{t('runs:detail.title')}</h2>
        <button type="button" onClick={onClose} aria-label={t('common:actions.close')} className="text-muted-fg hover:text-fg">
          <X size={14} />
        </button>
      </div>
      <div className="flex flex-col gap-2">
        {rows.map(({ label, value }) => (
          <div key={label} className="flex flex-col gap-0.5">
            <span className="text-[10px] uppercase tracking-wide text-muted-fg">{label}</span>
            <span className="break-all font-mono text-[11px] text-fg">{value || '—'}</span>
          </div>
        ))}
      </div>
      {!flowIsDeleted && (
        <div className="pt-2">
          <Link
            to={`/flows/${run.flowId}`}
            className="text-xs text-primary hover:underline dark:text-accent"
          >
            {t('runs:detail.openCanvas')} →
          </Link>
        </div>
      )}
    </aside>
  );
}

type SortKey = 'enqueuedAt' | 'status' | 'triggeredBy';
type SortDir = 'asc' | 'desc';

export function LogsPage() {
  const { t } = useTranslation(['runs', 'common']);
  const orgId = useActiveOrgId() ?? '';
  const { data: runs, isLoading } = useListRuns(orgId, 200);
  const { data: flows } = useListFlows(orgId);
  const { data: flowOptions } = useFlowFilterOptions(orgId);
  const statusLabels = useStatusLabels();
  const triggerLabels = useTriggerLabels();

  const flowsById = useMemo(
    () => new Map((flows ?? []).map((f) => [f.flowId, f])),
    [flows],
  );

  const sortedFilterOptions = useMemo(() => {
    if (!flowOptions) return { active: [], deleted: [] };
    const active = flowOptions.filter((f) => !f.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
    const deleted = flowOptions.filter((f) => !!f.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
    return { active, deleted };
  }, [flowOptions]);

  const deletedFlowIds = useMemo(
    () => new Set(sortedFilterOptions.deleted.map((f) => f.flowId)),
    [sortedFilterOptions],
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [filterStatuses, setFilterStatuses] = useState<Set<RunStatusENUM>>(() =>
    parseStatusParam(searchParams.get('status')),
  );
  const [filterTrigger, setFilterTrigger] = useState<RunTriggerENUM | ''>('');
  const [filterFlowId, setFilterFlowId] = useState(() => searchParams.get('flowId') ?? '');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'enqueuedAt', dir: 'desc' });
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FlowRun | null>(null);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (filterStatuses.size === 0) {
      next.delete('status');
    } else {
      next.set('status', [...filterStatuses].join(','));
    }
    if (filterFlowId) {
      next.set('flowId', filterFlowId);
    } else {
      next.delete('flowId');
    }
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [filterStatuses, filterFlowId, searchParams, setSearchParams]);

  function toggleStatus(s: RunStatusENUM) {
    setFilterStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s); else next.add(s);
      return next;
    });
  }

  function exportCsv(rs: FlowRun[]) {
    const header = [
      t('runs:list.column.flow'),
      t('runs:inspect.meta.runId'),
      t('runs:list.column.status'),
      t('runs:list.column.trigger'),
      t('runs:csv.enqueued'),
      t('runs:list.column.startedAt'),
      t('runs:csv.finished'),
      t('runs:list.column.duration'),
    ];
    const rows = rs.map((r) => {
      const flowName = flowsById.get(r.flowId)?.name ?? r.flowId;
      const dur = durationLabel(r);
      return [
        flowName,
        r.flowRunId,
        statusLabels[r.status],
        triggerLabels[r.triggeredBy],
        absoluteTime(r.enqueuedAt),
        absoluteTime(r.startedAt),
        absoluteTime(r.finishedAt),
        dur,
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
    });
    const csv = '﻿' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `runs-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const filtered = useMemo(() => {
    let result = runs ?? [];
    if (filterStatuses.size > 0) result = result.filter((r) => filterStatuses.has(r.status));
    if (filterTrigger) result = result.filter((r) => r.triggeredBy === filterTrigger);
    if (filterFlowId)  result = result.filter((r) => r.flowId === filterFlowId);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((r) => {
        const name = flowsById.get(r.flowId)?.name ?? '';
        return (
          name.toLowerCase().includes(q) ||
          r.flowRunId.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q)
        );
      });
    }
    return [...result].sort((a, b) => {
      let cmp = 0;
      if (sort.key === 'enqueuedAt') {
        cmp = new Date(a.enqueuedAt).getTime() - new Date(b.enqueuedAt).getTime();
      } else if (sort.key === 'status') {
        cmp = a.status.localeCompare(b.status);
      } else if (sort.key === 'triggeredBy') {
        cmp = a.triggeredBy.localeCompare(b.triggeredBy);
      }
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [runs, filterStatuses, filterTrigger, filterFlowId, search, sort, flowsById]);

  const selectedRun = useMemo(
    () => filtered.find((r) => r.flowRunId === selectedRunId) ?? null,
    [filtered, selectedRunId],
  );

  function toggleSort(key: SortKey) {
    setSort((s) => s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' });
  }

  function SortIcon({ col }: { col: SortKey }) {
    if (sort.key !== col) return null;
    return sort.dir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />;
  }

  const hasActiveFilters = filterStatuses.size > 0 || filterTrigger || filterFlowId || search;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-sidebar-bg px-4 py-2.5">
        <h1 className="mr-2 text-sm font-semibold text-fg">{t('runs:page.title')}</h1>

        <div className="flex items-center gap-1.5 rounded-md border border-border bg-card-bg px-2 py-1 text-xs text-muted-fg focus-within:border-primary">
          <Search size={12} />
          <input
            type="search"
            aria-label={t('common:actions.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('common:search.placeholder')}
            className="w-36 bg-transparent text-fg placeholder:text-muted-fg focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {Object.values(RunStatusENUM).map((s) => {
            const active = filterStatuses.has(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => toggleStatus(s)}
                aria-pressed={active}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                  active
                    ? cn('border-transparent', STATUS_STYLES[s])
                    : 'border-border bg-card-bg text-muted-fg hover:text-fg',
                )}
              >
                {statusLabels[s]}
              </button>
            );
          })}
        </div>

        <select
          value={filterTrigger}
          onChange={(e) => setFilterTrigger(e.target.value as RunTriggerENUM | '')}
          className="rounded-md border border-border bg-card-bg px-2 py-1 text-xs text-fg focus:outline-none"
        >
          <option value="">{t('runs:filter.allTriggers')}</option>
          {Object.values(RunTriggerENUM).map((tr) => (
            <option key={tr} value={tr}>{triggerLabels[tr]}</option>
          ))}
        </select>

        <select
          value={filterFlowId}
          onChange={(e) => setFilterFlowId(e.target.value)}
          className="rounded-md border border-border bg-card-bg px-2 py-1 text-xs text-fg focus:outline-none"
        >
          <option value="">{t('runs:list.filter.allFlows')}</option>
          {sortedFilterOptions.active.length > 0 && (
            <optgroup label={t('runs:flowFilter.activeSectionLabel')}>
              {sortedFilterOptions.active.map((f) => (
                <option key={f.flowId} value={f.flowId}>{f.name}</option>
              ))}
            </optgroup>
          )}
          {sortedFilterOptions.deleted.length > 0 && (
            <optgroup label={t('runs:flowFilter.deletedSectionLabel')}>
              {sortedFilterOptions.deleted.map((f) => (
                <option key={f.flowId} value={f.flowId}>
                  {t('runs:flowFilter.deletedSuffix', { name: f.name })}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setFilterStatuses(new Set()); setFilterTrigger(''); setFilterFlowId(''); }}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-fg hover:text-fg"
          >
            <X size={11} /> {t('common:actions.clear')}
          </button>
        )}

        <span className="ml-auto text-xs text-muted-fg">
          {t('runs:runCount', { count: filtered.length })}
        </span>

        <button
          type="button"
          onClick={() => exportCsv(filtered)}
          className="flex items-center gap-1.5 rounded-md border border-border bg-card-bg px-2.5 py-1 text-xs text-fg hover:bg-muted"
        >
          <Download size={12} /> {t('runs:exportCsv')}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-auto">
          {isLoading && (
            <p className="px-4 py-8 text-sm text-muted-fg">{t('common:status.loading')}</p>
          )}
          {!isLoading && filtered.length === 0 && (
            <p className="px-4 py-8 text-sm text-muted-fg">{t('runs:list.noMatch')}</p>
          )}
          {!isLoading && filtered.length > 0 && (
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-border bg-muted text-left text-xs font-medium text-muted-fg">
                  <th className="px-4 py-2.5">{t('runs:list.column.flow')}</th>
                  <th
                    className="cursor-pointer select-none px-4 py-2.5 hover:text-fg"
                    onClick={() => toggleSort('enqueuedAt')}
                  >
                    <span className="flex items-center gap-1">{t('common:label.created')} <SortIcon col="enqueuedAt" /></span>
                  </th>
                  <th
                    className="cursor-pointer select-none px-4 py-2.5 hover:text-fg"
                    onClick={() => toggleSort('status')}
                  >
                    <span className="flex items-center gap-1">{t('runs:list.column.status')} <SortIcon col="status" /></span>
                  </th>
                  <th
                    className="cursor-pointer select-none px-4 py-2.5 hover:text-fg"
                    onClick={() => toggleSort('triggeredBy')}
                  >
                    <span className="flex items-center gap-1">{t('runs:list.column.trigger')} <SortIcon col="triggeredBy" /></span>
                  </th>
                  <th className="px-4 py-2.5">{t('runs:list.column.cost')}</th>
                  <th className="px-4 py-2.5 text-right">{t('runs:list.column.duration')}</th>
                  <th className="w-10 px-2 py-2.5" aria-label={t('common:label.actions')} />
                  <th className="w-10 px-2 py-2.5" aria-label={t('runs:inspect.title', { id: '' })} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((run) => {
                  const flow = flowsById.get(run.flowId);
                  const isSelected = run.flowRunId === selectedRunId;
                  return (
                    <tr
                      key={run.flowRunId}
                      onClick={() => setSelectedRunId(isSelected ? null : run.flowRunId)}
                      className={cn(
                        'cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-muted',
                        isSelected && 'bg-muted ring-1 ring-inset ring-primary/30',
                      )}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: `hsl(${flowHue(run.flowId)}, 60%, 55%)` }}
                          />
                          {flow ? (
                            <span
                              className="font-medium text-fg hover:underline"
                              onClick={(e) => { e.stopPropagation(); }}
                            >
                              {deletedFlowIds.has(run.flowId) ? (
                                <span className="text-muted-fg">{flow.name}</span>
                              ) : (
                                <Link to={`/flows/${flow.flowId}`}>{flow.name}</Link>
                              )}
                            </span>
                          ) : (
                            <span className="font-mono text-xs text-muted-fg">{run.flowId.slice(0, 8)}…</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-muted-fg" title={absoluteTime(run.enqueuedAt)}>
                        <span className="flex items-center gap-1">
                          <Clock size={11} className="shrink-0" />
                          {relativeTime(run.enqueuedAt)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5"><StatusBadge status={run.status} /></td>
                      <td className="px-4 py-2.5"><TriggerBadge trigger={run.triggeredBy} /></td>
                      <td className="px-4 py-2.5 text-muted-fg">—</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-fg">{durationLabel(run)}</td>
                      <td className="px-2 py-2.5 text-right">
                        {CANCELLABLE_STATUSES.has(run.status) ? (
                          <button
                            type="button"
                            aria-label={t('runs:inspect.cancel')}
                            title={t('runs:inspect.cancel')}
                            onClick={(e) => { e.stopPropagation(); setCancelTarget(run); }}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-fg hover:bg-muted hover:text-red-600"
                          >
                            <X size={14} />
                          </button>
                        ) : null}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Link
                          to={`/organizations/${orgId}/runs/${run.flowRunId}/inspect`}
                          title={t('runs:inspect.title', { id: run.flowRunId.slice(0, 8) + '…' })}
                          aria-label={t('runs:inspect.openSnapshot')}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-fg hover:bg-muted hover:text-primary"
                        >
                          <ExternalLink size={12} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {selectedRun && (
          <RunDetailPanel
            run={selectedRun}
            flowName={flowsById.get(selectedRun.flowId)?.name ?? selectedRun.flowId}
            flowIsDeleted={deletedFlowIds.has(selectedRun.flowId)}
            onClose={() => setSelectedRunId(null)}
          />
        )}
      </div>

      <CancelRunModal
        open={cancelTarget !== null}
        organizationId={orgId}
        flowRunId={cancelTarget?.flowRunId ?? ''}
        flowName={cancelTarget ? (flowsById.get(cancelTarget.flowId)?.name ?? cancelTarget.flowId) : ''}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}
