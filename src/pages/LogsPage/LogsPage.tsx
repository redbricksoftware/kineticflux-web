import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Search, Download, X, Clock, ChevronUp, ChevronDown, ExternalLink,
} from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useListRuns } from '@/api/runs/useListRuns';
import { useListFlows } from '@/api/flows/useListFlows';
import { CancelRunModal } from '@/modals/CancelRunModal/CancelRunModal';
import { StatusBadge, STATUS_STYLES } from '@/components/runs/StatusBadge';
import { cn } from '@/lib/utils';

const CANCELLABLE_STATUSES: ReadonlySet<RunStatusENUM> = new Set([RunStatusENUM.QUEUED, RunStatusENUM.RUNNING]);

function parseStatusParam(raw: string | null): Set<RunStatusENUM> {
  if (!raw) return new Set();
  const valid = new Set(Object.values(RunStatusENUM));
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean) as RunStatusENUM[];
  return new Set(parts.filter((p) => valid.has(p)));
}

// ── Helpers ───────────────────────────────────────────────────────────────────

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

function exportCsv(runs: FlowRun[], flowsById: Map<string, { name: string }>) {
  const header = ['Flow', 'Run ID', 'Status', 'Trigger', 'Enqueued', 'Started', 'Finished', 'Duration'];
  const rows = runs.map((r) => {
    const flowName = flowsById.get(r.flowId)?.name ?? r.flowId;
    const dur = durationLabel(r);
    return [
      flowName,
      r.flowRunId,
      r.status,
      r.triggeredBy,
      absoluteTime(r.enqueuedAt),
      absoluteTime(r.startedAt),
      absoluteTime(r.finishedAt),
      dur,
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
  });
  // Prepend UTF-8 BOM so Excel doesn't decode as Mac Roman (turns — into ‚Äî).
  const csv = '﻿' + [header.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `runs-export-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Trigger badge ─────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'Running',
  [RunStatusENUM.QUEUED]:    'Queued',
  [RunStatusENUM.SUCCEEDED]: 'Completed',
  [RunStatusENUM.FAILED]:    'Error',
  [RunStatusENUM.TIMED_OUT]: 'Timed out',
  [RunStatusENUM.CANCELLED]: 'Cancelled',
};

const TRIGGER_STYLES: Record<RunTriggerENUM, string> = {
  [RunTriggerENUM.WEBHOOK]:      'bg-cyan-100   text-cyan-700   dark:bg-cyan-900/40   dark:text-cyan-300',
  [RunTriggerENUM.API]:          'bg-blue-100   text-blue-700   dark:bg-blue-900/40   dark:text-blue-300',
  [RunTriggerENUM.SCHEDULE]:     'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  [RunTriggerENUM.MANUAL_UI]:    'bg-zinc-100   text-zinc-600   dark:bg-zinc-800      dark:text-zinc-400',
  [RunTriggerENUM.MANUAL_RERUN]:   'bg-zinc-100   text-zinc-600   dark:bg-zinc-800      dark:text-zinc-400',
  [RunTriggerENUM.MCP]:            'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  [RunTriggerENUM.TEMPLATE_TEST]:  'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
};

const TRIGGER_LABELS: Record<RunTriggerENUM, string> = {
  [RunTriggerENUM.WEBHOOK]:      'Webhook',
  [RunTriggerENUM.API]:          'API',
  [RunTriggerENUM.SCHEDULE]:     'Schedule',
  [RunTriggerENUM.MANUAL_UI]:    'Manual',
  [RunTriggerENUM.MANUAL_RERUN]:  'Rerun',
  [RunTriggerENUM.MCP]:           'MCP',
  [RunTriggerENUM.TEMPLATE_TEST]: 'Template test',
};

function TriggerBadge({ trigger }: { trigger: RunTriggerENUM }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', TRIGGER_STYLES[trigger])}>
      {TRIGGER_LABELS[trigger]}
    </span>
  );
}

// ── Run detail panel ──────────────────────────────────────────────────────────

interface RunDetailPanelProps {
  run: FlowRun;
  flowName: string;
  onClose: () => void;
}

function RunDetailPanel({ run, flowName, onClose }: RunDetailPanelProps) {
  const rows: { label: string; value: string }[] = [
    { label: 'Run ID',    value: run.flowRunId },
    { label: 'Flow',      value: flowName },
    { label: 'Status',    value: STATUS_LABELS[run.status] },
    { label: 'Trigger',   value: TRIGGER_LABELS[run.triggeredBy] },
    { label: 'Enqueued',  value: absoluteTime(run.enqueuedAt) },
    { label: 'Started',   value: absoluteTime(run.startedAt) },
    { label: 'Finished',  value: absoluteTime(run.finishedAt) },
    { label: 'Duration',  value: durationLabel(run) },
  ];

  return (
    <aside className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-l border-border bg-card-bg p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-fg">Run details</h2>
        <button type="button" onClick={onClose} aria-label="Close panel" className="text-muted-fg hover:text-fg">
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
      <div className="pt-2">
        <Link
          to={`/flows/${run.flowId}`}
          className="text-xs text-primary hover:underline dark:text-accent"
        >
          Open flow canvas →
        </Link>
      </div>
    </aside>
  );
}

// ── Sort types ────────────────────────────────────────────────────────────────

type SortKey = 'enqueuedAt' | 'status' | 'triggeredBy';
type SortDir = 'asc' | 'desc';

// ── LogsPage ──────────────────────────────────────────────────────────────────

export function LogsPage() {
  const orgId = useActiveOrgId() ?? '';
  const { data: runs, isLoading } = useListRuns(orgId, 200);
  const { data: flows } = useListFlows(orgId);

  const flowsById = useMemo(
    () => new Map((flows ?? []).map((f) => [f.flowId, f])),
    [flows],
  );

  // ── Filters ──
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

  // Sync filterStatuses + filterFlowId → URL.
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
      {/* ── Top bar ── */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-sidebar-bg px-4 py-2.5">
        <h1 className="mr-2 text-sm font-semibold text-fg">Runs &amp; Logs</h1>

        {/* Search */}
        <div className="flex items-center gap-1.5 rounded-md border border-border bg-card-bg px-2 py-1 text-xs text-muted-fg focus-within:border-primary">
          <Search size={12} />
          <input
            type="search"
            aria-label="Search runs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search…"
            className="w-36 bg-transparent text-fg placeholder:text-muted-fg focus:outline-none"
          />
        </div>

        {/* Status filter (multi-select chips) */}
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
                {STATUS_LABELS[s]}
              </button>
            );
          })}
        </div>

        {/* Trigger filter */}
        <select
          value={filterTrigger}
          onChange={(e) => setFilterTrigger(e.target.value as RunTriggerENUM | '')}
          className="rounded-md border border-border bg-card-bg px-2 py-1 text-xs text-fg focus:outline-none"
        >
          <option value="">All triggers</option>
          {Object.values(RunTriggerENUM).map((t) => (
            <option key={t} value={t}>{TRIGGER_LABELS[t]}</option>
          ))}
        </select>

        {/* Flow filter */}
        <select
          value={filterFlowId}
          onChange={(e) => setFilterFlowId(e.target.value)}
          className="rounded-md border border-border bg-card-bg px-2 py-1 text-xs text-fg focus:outline-none"
        >
          <option value="">All flows</option>
          {(flows ?? []).map((f) => (
            <option key={f.flowId} value={f.flowId}>{f.name}</option>
          ))}
        </select>

        {/* Clear filters */}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setFilterStatuses(new Set()); setFilterTrigger(''); setFilterFlowId(''); }}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-fg hover:text-fg"
          >
            <X size={11} /> Clear
          </button>
        )}

        <span className="ml-auto text-xs text-muted-fg">{filtered.length} run{filtered.length !== 1 ? 's' : ''}</span>

        {/* Export CSV */}
        <button
          type="button"
          onClick={() => exportCsv(filtered, flowsById)}
          className="flex items-center gap-1.5 rounded-md border border-border bg-card-bg px-2.5 py-1 text-xs text-fg hover:bg-muted"
        >
          <Download size={12} /> Export CSV
        </button>
      </div>

      {/* ── Table + detail panel ── */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Table */}
        <div className="min-w-0 flex-1 overflow-auto">
          {isLoading && (
            <p className="px-4 py-8 text-sm text-muted-fg">Loading…</p>
          )}
          {!isLoading && filtered.length === 0 && (
            <p className="px-4 py-8 text-sm text-muted-fg">No runs match the current filters.</p>
          )}
          {!isLoading && filtered.length > 0 && (
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-border bg-muted text-left text-xs font-medium text-muted-fg">
                  <th className="px-4 py-2.5">Flow</th>
                  <th
                    className="cursor-pointer select-none px-4 py-2.5 hover:text-fg"
                    onClick={() => toggleSort('enqueuedAt')}
                  >
                    <span className="flex items-center gap-1">Date <SortIcon col="enqueuedAt" /></span>
                  </th>
                  <th
                    className="cursor-pointer select-none px-4 py-2.5 hover:text-fg"
                    onClick={() => toggleSort('status')}
                  >
                    <span className="flex items-center gap-1">Status <SortIcon col="status" /></span>
                  </th>
                  <th
                    className="cursor-pointer select-none px-4 py-2.5 hover:text-fg"
                    onClick={() => toggleSort('triggeredBy')}
                  >
                    <span className="flex items-center gap-1">Trigger <SortIcon col="triggeredBy" /></span>
                  </th>
                  <th className="px-4 py-2.5">Cost</th>
                  <th className="px-4 py-2.5 text-right">Duration</th>
                  <th className="w-10 px-2 py-2.5" aria-label="Actions" />
                  <th className="w-10 px-2 py-2.5" aria-label="Inspect" />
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
                              <Link to={`/flows/${flow.flowId}`}>{flow.name}</Link>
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
                            aria-label="Cancel run"
                            title="Cancel run"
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
                          title={`Inspect run ${run.flowRunId.slice(0, 8)}…`}
                          aria-label="Open run snapshot"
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

        {/* Detail panel */}
        {selectedRun && (
          <RunDetailPanel
            run={selectedRun}
            flowName={flowsById.get(selectedRun.flowId)?.name ?? selectedRun.flowId}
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
