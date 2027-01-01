import { useEffect, useMemo, useRef, useState } from 'react';
import { RUN_FAILURE_NAMESPACES, runFailureOf } from '@/modals/shared/runErrors';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  Search, Download, X, Clock, ChevronUp, ChevronDown, RotateCcw, Pencil, Sparkles,
} from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { FlowRunKindENUM, RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { useTranslatedManifests } from '@/hooks/useTranslatedManifests';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';
import { useListRuns, runListsFilter } from '@/api/runs/useListRuns';
import { useListFlows } from '@/api/flows/useListFlows';
import { useFlowFilterOptions } from '@/api/flows/useFlowFilterOptions';
import { isTerminalRunStatus } from '@/api/runs/runStatus';
import { fetchRunChain } from '@/api/runs';
import { CancelRunModal } from '@/modals/CancelRunModal/CancelRunModal';
import { StatusBadge } from '@/components/runs/StatusBadge';
import { STATUS_STYLES, useStatusLabels } from '@/components/runs/statusLabels';
import { useAlertStore } from '@/stores/alertStore';
import { client } from '@/api/client';
import { reportError } from '@/lib/reportError';
import { cn } from '@/lib/utils';
import { isUuid } from '@/lib/uuid';
import { formatRelativeTime } from '@/lib/format/relativeTime';
import { formatDuration } from '@/lib/format/duration';
import { formatUsdMicros } from '@/lib/formatUsdMicros';
import { IconButton, IconLink, Input, Select, SecondaryButton, CancelButton, ConfirmDialog, LoadFailed, RefreshFailed } from '@/components/ui';
import { escapeCsvCell } from '@/lib/csvExport';
import { RowRerunButton } from './RowRerunButton';
import { rerunAlertFor, rerunErrorAlertFor, RERUN_LIMIT, type BulkRerunResponse } from './rerunFailed';

const CANCELLABLE_STATUSES: ReadonlySet<RunStatusENUM> = new Set([RunStatusENUM.QUEUED, RunStatusENUM.RUNNING]);

// svc caps the runs list at 200 (ListRunsQueryDTO @Max(200)). It filters by flow
// and by one status; search, trigger, several statuses and sorting are client-side
// over this window. When the raw result hits the cap, those can miss older runs,
// so we surface a banner (ST-UX-1). Real server-side pagination is a tracked follow-up.
const RUN_LIMIT = 200;

function parseStatusParam(raw: string | null): Set<RunStatusENUM> {
  if (!raw) return new Set();
  const valid = new Set(Object.values(RunStatusENUM));
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean) as RunStatusENUM[];
  return new Set(parts.filter((p) => valid.has(p)));
}

// web-28-F2: validate URL params against known enum/literal sets — fallback to
// '' / default values on unknown input, mirroring parseStatusParam.
const VALID_TRIGGERS = new Set(Object.values(RunTriggerENUM));
function parseTriggerParam(raw: string | null): RunTriggerENUM | '' {
  if (!raw) return '';
  return VALID_TRIGGERS.has(raw as RunTriggerENUM) ? (raw as RunTriggerENUM) : '';
}

const VALID_SORT_KEYS: ReadonlySet<string> = new Set<SortKey>(['enqueuedAt', 'status', 'triggeredBy']);
const VALID_SORT_DIRS: ReadonlySet<string> = new Set<SortDir>(['asc', 'desc']);
function parseSortKeyParam(raw: string | null): SortKey {
  return VALID_SORT_KEYS.has(raw ?? '') ? (raw as SortKey) : 'enqueuedAt';
}
function parseSortDirParam(raw: string | null): SortDir {
  return VALID_SORT_DIRS.has(raw ?? '') ? (raw as SortDir) : 'desc';
}

function flowHue(flowId: string): number {
  let hash = 0;
  for (let i = 0; i < flowId.length; i++) {
    hash = (hash * 31 + flowId.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

function absoluteTime(date: Date | string | null | undefined, locale?: string): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleString(locale || undefined);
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
    [RunTriggerENUM.POLLING]:       t('trigger.polling'),
    [RunTriggerENUM.ASSIST]:        t('trigger.assist'),
    [RunTriggerENUM.STREAMING]:     t('trigger.streaming'),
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
  [RunTriggerENUM.POLLING]:        'bg-teal-100   text-teal-700   dark:bg-teal-900/40   dark:text-teal-300',
  [RunTriggerENUM.ASSIST]:         'bg-rose-100   text-rose-700   dark:bg-rose-900/40   dark:text-rose-300',
  [RunTriggerENUM.STREAMING]:      'bg-amber-100  text-amber-700  dark:bg-amber-900/40  dark:text-amber-300',
};

function TriggerBadge({ trigger }: { trigger: RunTriggerENUM }) {
  const labels = useTriggerLabels();
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', TRIGGER_STYLES[trigger])}>
      {labels[trigger]}
    </span>
  );
}

/**
 * Small `↻ N` badge for rows that are part of a manual-rerun chain
 * (`chainCount` > 1 — a list-read-path-only projection, WEB-ARCH-003).
 * Chain membership is fetched lazily on click, never prefetched for the
 * whole list, then navigates to the newest (last) chain entry — which may
 * not be the row itself (spec 2026-07-18-rerun-ux §web "Logs page").
 */
function ChainBadge({ orgId, run }: { orgId: string; run: FlowRun }) {
  const { t } = useTranslation('runs');
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function handleClick() {
    if (pending) return;
    setPending(true);
    try {
      const chain = await fetchRunChain(orgId, run.flowRunId);
      const newest = chain[chain.length - 1];
      if (newest) {
        navigate(`/organizations/${orgId}/runs/${newest.flowRunId}/inspect`);
      }
    } catch (err) {
      reportError({ id: 'chain-badge-fetch', boundary: 'run', error: err });
    } finally {
      setPending(false);
    }
  }

  const title = t('runs:chain.badgeTitle', { count: run.chainCount });

  return (
    // eslint-disable-next-line no-restricted-syntax -- compact inline badge-button; no intent-button variant fits a small pill trigger inside a table cell
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); void handleClick(); }}
      disabled={pending}
      title={title}
      aria-label={title}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-fg hover:text-fg disabled:opacity-50"
    >
      <RotateCcw size={9} aria-hidden="true" />
      {run.chainCount}
    </button>
  );
}

type SortKey = 'enqueuedAt' | 'status' | 'triggeredBy';
type SortDir = 'asc' | 'desc';

// Module-scope so it isn't re-created on every LogsPage render
// (react-hooks/static-components). Reads sort state via props.
function SortIcon({ col, sort }: { col: SortKey; sort: { key: SortKey; dir: SortDir } }) {
  if (sort.key !== col) return null;
  return sort.dir === 'asc'
    ? <ChevronUp size={12} aria-hidden="true" />
    : <ChevronDown size={12} aria-hidden="true" />;
}

/** WEB-XUX-008: aria-sort value for a sortable column header. */
function ariaSortFor(col: SortKey, sort: { key: SortKey; dir: SortDir }): 'ascending' | 'descending' | 'none' {
  if (sort.key !== col) return 'none';
  return sort.dir === 'asc' ? 'ascending' : 'descending';
}

/** Why it failed, in one line. An older svc does not say it in the list. */
function FailureLine({ error, manifests }: { error: FlowRun['error'] | undefined; manifests: readonly ComponentManifestDTO[] }) {
  const { t } = useTranslation(RUN_FAILURE_NAMESPACES);
  const failure = runFailureOf(error, t, [], manifests);
  if (!failure) return null;
  const rawMsg = (error as { message?: unknown } | null | undefined)?.message;
  const rawMessage = typeof rawMsg === 'string' ? rawMsg : '';
  const titleLines = [failure.text, ...failure.details];
  if (failure.translated && rawMessage && rawMessage !== failure.text) {
    titleLines.push(rawMessage);
  }
  return <p className="mt-0.5 max-w-md line-clamp-2 text-xs text-muted-fg" title={titleLines.join('\n')}>{failure.text}</p>;
}

export function LogsPage() {
  const { t, i18n } = useTranslation(['runs', 'common']);
  const { t: tFailure } = useTranslation(RUN_FAILURE_NAMESPACES);
  const orgId = useActiveOrgId() ?? '';
  const { data: flows } = useListFlows(orgId);
  const { data: flowOptions } = useFlowFilterOptions(orgId);
  const statusLabels = useStatusLabels();
  const triggerLabels = useTriggerLabels();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canExecute = hasPermission(orgId, PermissionENUM.FLOW_EXECUTE);
  const push = useAlertStore((s) => s.push);
  const queryClient = useQueryClient();
  const [rerunPending, setRerunPending] = useState(false);
  /** The button in the message about the rest does not know of `rerunPending`. */
  const rerunRunning = useRef(false);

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

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // WEB-BUG-021: dashboard RecentAlerts rows deep-link with `?runId=<id>`
  // (per spec §5.A widget 5) rather than `q` — accept it as a seed for the
  // same search filter, which already matches on flowRunId substring.
  const [search, setSearch] = useState(() => searchParams.get('q') ?? searchParams.get('runId') ?? '');
  const [filterStatuses, setFilterStatuses] = useState<Set<RunStatusENUM>>(() =>
    parseStatusParam(searchParams.get('status')),
  );
  const [filterTrigger, setFilterTrigger] = useState<RunTriggerENUM | ''>(
    // web-28-F2: validate against RunTriggerENUM before accepting
    () => parseTriggerParam(searchParams.get('trigger')),
  );
  const [filterFlowId, setFilterFlowId] = useState(() => searchParams.get('flowId') ?? '');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>(() => ({
    // web-28-F2: clamp to known literal sets
    key: parseSortKeyParam(searchParams.get('sortKey')),
    dir: parseSortDirParam(searchParams.get('sortDir')),
  }));
  // svc filters before it cuts the list off, so older runs are found too. It takes one status; the rest is filtered below.
  const query = useListRuns(orgId, RUN_LIMIT, {
    staleTime: 15_000,
    flowId: isUuid(filterFlowId) ? filterFlowId : undefined,
    status: filterStatuses.size === 1 ? [...filterStatuses][0] : undefined,
  });
  const { data: runs, isLoading, isError, isPlaceholderData } = query;
  const hasComponentError = useMemo(
    () =>
      (runs ?? []).some((r) => {
        const msg = (r.error as { message?: unknown } | null | undefined)?.message;
        return typeof msg === 'string' && /^Component '[^']+' at vertex '[^']+' threw:/.test(msg);
      }),
    [runs],
  );
  const manifests = useTranslatedManifests(hasComponentError);
  const manifestList = useMemo(() => [...manifests.values()], [manifests]);
  /** The runs that "rerun all failed" asks about. */
  const [rerunTargets, setRerunTargets] = useState<{ runIds: string[]; rerunAlready: number } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FlowRun | null>(null);

  /** One is opened. Several are in the list, unless a filter hides them; that of the flow does not. */
  const showNewerRuns = (runIds: string[]) => {
    if (runIds.length === 1) {
      void navigate(`/organizations/${orgId}/runs/${runIds[0]!}/inspect`);
      return;
    }
    setSearch('');
    setFilterStatuses(new Set());
    setFilterTrigger('');
  };

  const rerunRuns = async (runIds: string[], isRest = false) => {
    const rerunRest = (rest: string[]) => void rerunRuns(rest, true);
    // None: a second click in the question while it fades out, after the answer.
    if (rerunRunning.current || runIds.length === 0) return;
    rerunRunning.current = true;
    setRerunPending(true);
    try {
      const resp = await client.post<BulkRerunResponse>(
        `/organizations/${orgId}/runs/rerun-bulk`,
        { flowRunIds: runIds },
      );
      push({ ...rerunAlertFor(resp.data, t, showNewerRuns, rerunRest), dedupeKey: 'rerun-all-failed' });
    } catch (err) {
      push({ ...rerunErrorAlertFor(err, t, isRest ? { runIds, rerun: rerunRest } : undefined), dedupeKey: 'rerun-all-failed' });
    } finally {
      rerunRunning.current = false;
      setRerunPending(false);
      setRerunTargets(null);
      // Whatever the answer was: the new runs are to appear at once, and those that were rerun are not to be offered again.
      void queryClient.invalidateQueries(runListsFilter(orgId));
    }
  };

  // The router applies what this page writes in a transition, so newer input can
  // come first, and an own write is not to be taken for a navigation from outside
  // (web-049-02). So each write carries a mark in the state of its history entry.
  const location = useLocation();
  // Seeded from the mount, so the `useState` initializers above — including the
  // `runId` alias — remain the source of truth for a fresh mount.
  const seenLocation = useRef(location.key);
  const openWrites = useRef(new Set<string>());
  /** What the params are, or are going to be. */
  const targetParams = useRef(searchParams.toString());

  // ONE effect owns both directions of the URL ⇄ state sync. It used to only
  // ever write state → params while still listing `searchParams` in its deps,
  // so params arriving on an in-place navigation (a dashboard alert's
  // `?runId=`, a link's `?status=`) re-ran it and were immediately overwritten
  // from the state this page still held — the deep link was deleted unless it
  // happened to arrive on a fresh mount.
  useEffect(() => {
    const current = searchParams.toString();

    // ── params → state ──────────────────────────────────────────────────
    // An external change is the newer intent, so it wins over whatever the
    // user had selected here (same as if they had arrived on a fresh mount).
    if (location.key !== seenLocation.current) {
      seenLocation.current = location.key;
      const mark = (location.state as { logsFilters?: string } | null)?.logsFilters;
      if (!mark || !openWrites.current.delete(mark)) {
        targetParams.current = current;
        setSearch(searchParams.get('q') ?? searchParams.get('runId') ?? '');
        setFilterStatuses(parseStatusParam(searchParams.get('status')));
        setFilterTrigger(parseTriggerParam(searchParams.get('trigger')));
        setFilterFlowId(searchParams.get('flowId') ?? '');
        setSort({
          key: parseSortKeyParam(searchParams.get('sortKey')),
          dir: parseSortDirParam(searchParams.get('sortDir')),
        });
        // Those setState calls re-run this effect with the location already
        // recorded, and that pass takes the write-back branch below — which is
        // what normalizes the URL (consumes the `runId` alias, drops values that
        // failed validation). No loop: the write-back records what it wrote, so
        // the pass after it takes that for its own.
        return;
      }
    }

    // ── state → params ──────────────────────────────────────────────────
    const next = new URLSearchParams(searchParams);
    // One-time seed alias (WEB-BUG-021) — once consumed into `search` above,
    // the canonical `q` param below takes over; drop the alias so it doesn't
    // linger in the URL.
    next.delete('runId');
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
    if (filterTrigger) {
      next.set('trigger', filterTrigger);
    } else {
      next.delete('trigger');
    }
    if (search.trim()) {
      next.set('q', search.trim());
    } else {
      next.delete('q');
    }
    if (sort.key !== 'enqueuedAt' || sort.dir !== 'desc') {
      next.set('sortKey', sort.key);
      next.set('sortDir', sort.dir);
    } else {
      next.delete('sortKey');
      next.delete('sortDir');
    }
    if (next.toString() !== targetParams.current) {
      targetParams.current = next.toString();
      const mark = Math.random().toString(36);
      openWrites.current.add(mark);
      setSearchParams(next, { replace: true, state: { logsFilters: mark } });
    }
  }, [filterStatuses, filterFlowId, filterTrigger, search, sort, searchParams, setSearchParams, location]);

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
      t('runs:list.column.cost'),
    ];
    const rows = rs.map((r) => {
      const flowName = flowsById.get(r.flowId)?.name ?? r.flowId;
      const dur = r.startedAt
        ? formatDuration(
            (r.finishedAt ? new Date(r.finishedAt) : new Date()).getTime() -
            new Date(r.startedAt).getTime(),
          )
        : '—';
      return [
        flowName,
        r.flowRunId,
        statusLabels[r.status],
        triggerLabels[r.triggeredBy],
        absoluteTime(r.enqueuedAt, i18n.language),
        absoluteTime(r.startedAt, i18n.language),
        absoluteTime(r.finishedAt, i18n.language),
        dur,
        formatUsdMicros(r.totalCostMicros),
      ].map((v) => escapeCsvCell(String(v))).join(',');
    });
    // The header cells are translated copy — a locale whose translation
    // contains a comma or a quote would split into extra columns and misalign
    // every row beneath it, so they go through the same escape as the data.
    const csv = '﻿' + [header.map(escapeCsvCell).join(','), ...rows].join('\n');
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
        const failureText = runFailureOf(r.error, tFailure, [], manifestList)?.text ?? '';
        return (
          name.toLowerCase().includes(q) ||
          r.flowRunId.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q) ||
          failureText.toLowerCase().includes(q)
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
  }, [runs, filterStatuses, filterTrigger, filterFlowId, search, sort, flowsById, tFailure, manifestList]);

  function askRerunFailed() {
    const failed = filtered
      .filter((r) => (r.status === RunStatusENUM.FAILED || r.status === RunStatusENUM.TIMED_OUT) && r.kind !== FlowRunKindENUM.PARTIAL)
      .sort((a, b) => new Date(b.enqueuedAt).getTime() - new Date(a.enqueuedAt).getTime());
    const runIds = failed.filter((r) => !r.wasRerun).map((r) => r.flowRunId);
    if (runIds.length > 0) setRerunTargets({ runIds, rerunAlready: failed.length - runIds.length });
    else push({ variant: 'info', title: failed.length > 0 ? t('runs:rerunAllFailed.allRerun') : t('runs:rerunAllFailed.none') });
  }

  function toggleSort(key: SortKey) {
    setSort((s) => s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' });
  }

  const hasActiveFilters = filterStatuses.size > 0 || filterTrigger || filterFlowId || search;
  // The raw result hit the svc 200-row cap → older runs aren't loaded (ST-UX-1).
  const atRunCap = (runs?.length ?? 0) >= RUN_LIMIT;

  /** The list still is that of the filter before, and nothing in it matches this one. */
  const awaitingOther = isPlaceholderData && filtered.length === 0;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div role="search" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-sidebar-bg px-4 py-2.5">
        <h1 className="mr-1 shrink-0 text-sm font-semibold text-fg">{t('runs:page.title')}</h1>

        <div className="relative flex w-44 items-center">
          <Search size={12} aria-hidden="true" className="pointer-events-none absolute left-2.5 z-10 text-muted-fg" />
          <Input
            type="search"
            aria-label={t('common:actions.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('common:search.placeholder')}
            className="w-full [&_input]:pl-7"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {Object.values(RunStatusENUM).map((s) => {
            const active = filterStatuses.has(s);
            return (
              // eslint-disable-next-line no-restricted-syntax -- aria-pressed multi-select toggle pill; no intent-button covers a status-colored filter chip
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

        <div className="w-full sm:w-36">
        <Select
          aria-label={t('runs:filter.allTriggers')}
          value={filterTrigger}
          onChange={(e) => setFilterTrigger(e.target.value as RunTriggerENUM | '')}
        >
          <option value="">{t('runs:filter.allTriggers')}</option>
          {Object.values(RunTriggerENUM).map((tr) => (
            <option key={tr} value={tr}>{triggerLabels[tr]}</option>
          ))}
        </Select>
        </div>

        <div className="w-full sm:w-44">
        <Select
          aria-label={t('runs:list.filter.allFlows')}
          value={filterFlowId}
          onChange={(e) => setFilterFlowId(e.target.value)}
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
        </Select>
        </div>

        {hasActiveFilters && (
          <CancelButton
            onClick={() => { setSearch(''); setFilterStatuses(new Set()); setFilterTrigger(''); setFilterFlowId(''); }}
          >
            <X size={11} /> {t('common:actions.clear')}
          </CancelButton>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <span className="whitespace-nowrap text-xs text-muted-fg">
            {t('runs:runCount', { count: filtered.length })}
          </span>

          {filterFlowId && canExecute && (
            <SecondaryButton
              onClick={askRerunFailed}
              disabled={rerunPending}
              className="whitespace-nowrap"
            >
              <RotateCcw size={12} /> {t('runs:rerunAllFailed.button')}
            </SecondaryButton>
          )}

          <SecondaryButton
            onClick={() => exportCsv(filtered)}
            className="whitespace-nowrap"
          >
            <Download size={12} /> {t('runs:exportCsv')}
          </SecondaryButton>
        </div>
      </div>

      {atRunCap && (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
        >
          <Clock size={12} className="shrink-0" />
          {t('runs:list.capBanner', { count: RUN_LIMIT })}
        </div>
      )}

      <RefreshFailed query={query} />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-auto">
          {(isLoading || awaitingOther) && (
            <p className="px-4 py-8 text-sm text-muted-fg">{t('common:status.loading')}</p>
          )}
          {isError && !runs && (
            <div className="px-4 py-8">
              <LoadFailed query={query} title={t('runs:list.errorLoad')} />
            </div>
          )}
          {runs && !awaitingOther && filtered.length === 0 && (
            <p className="px-4 py-8 text-sm text-muted-fg">{t('runs:list.noMatch')}</p>
          )}
          {filtered.length > 0 && (
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-border bg-muted text-left text-xs font-medium text-muted-fg">
                  <th className="min-w-[12rem] px-4 py-2.5">{t('runs:list.column.flow')}</th>
                  <th className="px-4 py-2.5" aria-sort={ariaSortFor('enqueuedAt', sort)}>
                    {/* eslint-disable-next-line no-restricted-syntax -- sortable column-header toggle; no intent button variant fits an unstyled inline header control */}
                    <button
                      type="button"
                      className="flex items-center gap-1 select-none hover:text-fg"
                      onClick={() => toggleSort('enqueuedAt')}
                    >
                      {t('common:label.created')} <SortIcon col="enqueuedAt" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-2.5" aria-sort={ariaSortFor('status', sort)}>
                    {/* eslint-disable-next-line no-restricted-syntax -- sortable column-header toggle; no intent button variant fits an unstyled inline header control */}
                    <button
                      type="button"
                      className="flex items-center gap-1 select-none hover:text-fg"
                      onClick={() => toggleSort('status')}
                    >
                      {t('runs:list.column.status')} <SortIcon col="status" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-2.5" aria-sort={ariaSortFor('triggeredBy', sort)}>
                    {/* eslint-disable-next-line no-restricted-syntax -- sortable column-header toggle; no intent button variant fits an unstyled inline header control */}
                    <button
                      type="button"
                      className="flex items-center gap-1 select-none hover:text-fg"
                      onClick={() => toggleSort('triggeredBy')}
                    >
                      {t('runs:list.column.trigger')} <SortIcon col="triggeredBy" sort={sort} />
                    </button>
                  </th>
                  <th className="px-4 py-2.5">{t('runs:list.column.cost')}</th>
                  <th className="px-4 py-2.5 text-right">{t('runs:list.column.duration')}</th>
                  <th className="px-2 py-2.5 text-right">{t('common:label.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((run) => {
                  const flow = flowsById.get(run.flowId);
                  const flowExists = Boolean(flow) && !deletedFlowIds.has(run.flowId);
                  return (
                    <tr
                      key={run.flowRunId}
                      data-testid={`run-row-${run.flowRunId}`}
                      tabIndex={0}
                      onClick={() => navigate(`/organizations/${orgId}/runs/${run.flowRunId}/inspect`)}
                      onKeyDown={(e) => {
                        // A key on a button or link in the row is for that one.
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          navigate(`/organizations/${orgId}/runs/${run.flowRunId}/inspect`);
                        }
                      }}
                      className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <td className="min-w-[12rem] max-w-[20rem] px-4 py-2.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: `hsl(${flowHue(run.flowId)}, 60%, 55%)` }}
                          />
                          {flow ? (
                            // bug 1a: the row itself already navigates to run-inspect
                            // (onClick above); the label used to override that with a
                            // link to the flow EDITOR, silently redirecting anyone who
                            // clicked the name instead of the row background. Point the
                            // label at the same run-inspect destination — "open the flow
                            // in the editor" is now a distinct action button below.
                            //
                            // A deleted flow's name renders as that SAME link, only
                            // muted. It used to be a bare span inside this
                            // stopPropagation wrapper, which made it a dead zone: the
                            // wrapper suppressed the row's navigation and nothing took
                            // its place, while `hover:underline` still advertised a
                            // click target. Deleting a flow doesn't make its runs
                            // un-inspectable, so the row's own destination is the
                            // consistent one; "open flow in editor" stays hidden
                            // because that target really is gone.
                            <Link
                              to={`/organizations/${orgId}/runs/${run.flowRunId}/inspect`}
                              onClick={(e) => { e.stopPropagation(); }}
                              title={flow.name}
                              className={cn(
                                'line-clamp-2 font-medium [overflow-wrap:anywhere] hover:underline',
                                deletedFlowIds.has(run.flowId) ? 'text-muted-fg' : 'text-fg',
                              )}
                            >
                              {flow.name}
                            </Link>
                          ) : (
                            <span className="font-mono text-xs text-muted-fg">{run.flowId.slice(0, 8)}…</span>
                          )}
                          {(run.chainCount ?? 1) > 1 && <ChainBadge orgId={orgId} run={run} />}
                          {run.hasDiagnosis && (
                            // AUTODIAG Task 8: small AI-diagnosis indicator. Same destination as the
                            // row's own click handler (run inspect, where the Diagnosis panel already
                            // renders expanded by default) — this is a visible affordance, not a
                            // different navigation target. stopPropagation so the row's onClick
                            // doesn't ALSO fire (matches the "open flow in editor" IconLink above).
                            <IconLink
                              href={`/organizations/${orgId}/runs/${run.flowRunId}/inspect`}
                              aria-label={t('runs:list.diagnosisIndicator.label')}
                              title={t('runs:list.diagnosisIndicator.label')}
                              onClick={(e) => { e.stopPropagation(); }}
                            >
                              <Sparkles data-slot="icon" size={12} className="text-purple-500 dark:text-purple-400" />
                            </IconLink>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-muted-fg" title={absoluteTime(run.enqueuedAt, i18n.language)}>
                        <span className="flex items-center gap-1">
                          <Clock size={11} className="shrink-0" />
                          {run.enqueuedAt ? formatRelativeTime(new Date(run.enqueuedAt).getTime(), t) : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={run.status} />
                        {(run.status === RunStatusENUM.FAILED || run.status === RunStatusENUM.TIMED_OUT) && <FailureLine error={run.error} manifests={manifestList} />}
                      </td>
                      <td className="px-4 py-2.5"><TriggerBadge trigger={run.triggeredBy} /></td>
                      <td className="px-4 py-2.5 text-muted-fg tabular-nums">
                        {/* formatUsdMicros ceil-rounds to the cent (the universal
                            cost-rounding rule) and renders "—" for 0/absent. The
                            old inline `/10000n` truncated instead, so every
                            sub-cent run claimed to have been free. */}
                        {formatUsdMicros(run.totalCostMicros)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-fg">
                        {run.startedAt
                          ? formatDuration(
                              (run.finishedAt ? new Date(run.finishedAt) : new Date()).getTime() -
                              new Date(run.startedAt).getTime(),
                            )
                          : '—'}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {flowExists ? (
                            <IconLink
                              href={`/flows/${flow!.flowId}`}
                              aria-label={t('runs:list.openFlowInEditor')}
                              title={t('runs:list.openFlowInEditor')}
                              onClick={(e) => { e.stopPropagation(); }}
                            >
                              <Pencil data-slot="icon" size={14} />
                            </IconLink>
                          ) : null}
                          {canExecute && flowExists && isTerminalRunStatus(run.status) && run.kind !== FlowRunKindENUM.PARTIAL ? (
                            <RowRerunButton run={run} orgId={orgId} />
                          ) : null}
                          {canExecute && CANCELLABLE_STATUSES.has(run.status) ? (
                            <IconButton
                              aria-label={t('runs:inspect.cancel')}
                              title={t('runs:inspect.cancel')}
                              onClick={(e) => { e.stopPropagation(); setCancelTarget(run); }}
                            >
                              <X data-slot="icon" size={14} />
                            </IconButton>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={rerunTargets !== null}
        onClose={() => setRerunTargets(null)}
        title={t('runs:rerunAllFailed.confirmTitle')}
        description={[
          t('runs:rerunAllFailed.confirm', { count: Math.min(rerunTargets?.runIds.length ?? 0, RERUN_LIMIT) }),
          ...(rerunTargets?.rerunAlready ? [t('runs:rerunAllFailed.confirmRerunAlready', { count: rerunTargets.rerunAlready })] : []),
          ...((rerunTargets?.runIds.length ?? 0) > RERUN_LIMIT ? [t('runs:rerunAllFailed.confirmLimit', { limit: RERUN_LIMIT, total: rerunTargets?.runIds.length })] : []),
        ].join(' ')}
        confirmLabel={t('runs:rerunAllFailed.confirmButton')}
        cancelLabel={t('common:actions.cancel')}
        onConfirm={() => void rerunRuns((rerunTargets?.runIds ?? []).slice(0, RERUN_LIMIT))}
        busy={rerunPending}
      />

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
