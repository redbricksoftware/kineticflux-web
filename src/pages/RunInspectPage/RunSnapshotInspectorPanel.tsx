import { memo, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Copy, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { VertexSkipReason } from '@kineticflux/shared-dto/runs/flowRunVertexResult.entity';
import type { FlowRunVertexResultRow } from '@/api/runs/useVertexResults';
import { useDroppedUsage } from '@/api/runs/useDroppedUsage';
import { useVertexInput } from '@/api/runs/useVertexInput';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { useVertexPayload } from '@/api/runs/useVertexPayload';
import { useTierOrgConfig, useServedModels } from '@/api/tiers/useTierRegistry';
import { useTranslatedManifest } from '@/hooks/useTranslatedManifests';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { cn } from '@/lib/utils';
import { httpStatusOf } from '@/lib/httpError';
import type { VertexStatus } from '@/lib/runStatus';
import { formatUsdMicros } from '@/lib/formatUsdMicros';
import { deriveLlmTierBadge } from '@/lib/tierBadge';
import { IconButton, Input, readNumber } from '@/components/ui';
import { TierBadge } from '@/components/common/TierBadge';
import { ArtifactsTab } from './ArtifactsTab';
import { StepsTab } from './StepsTab';
import { redactRunPayload, redactRunText } from '@/lib/redactRunOutput';
import { RUN_FAILURE_NAMESPACES, runFailureOf } from '@/modals/shared/runErrors';
import { iterationPathOf, siblingIterationPath } from './useRunSnapshot';

const SHOW_IO: ReadonlySet<VertexResultStatusENUM> = new Set([
  VertexResultStatusENUM.BUILT,
  VertexResultStatusENUM.CACHED,
  VertexResultStatusENUM.FAILED,
  VertexResultStatusENUM.FAILED_HANDLED,
]);

/**
 * Row status (`VertexResultStatusENUM`, the server vocabulary) → the
 * browser-side `VertexStatus` vocabulary the legacy input/output hooks key
 * their react-query cache on.
 *
 * NOT a mechanical `toLowerCase()`, which is what the old
 * `status.toLowerCase() as VertexStatus | undefined` cast pretended: FAILED_HANDLED
 * lowercases to `'failed_handled'` while the union spells it `'failed-handled'`,
 * and TIMED_OUT has no member at all — so the cast asserted a type those values
 * do not inhabit. `undefined` is a legitimate key segment (it just means "no
 * status in the key"), and the statuses that map to it never reach the hooks
 * anyway since `SHOW_IO` gates `enabled`.
 *
 * Exhaustive by construction: a new enum member fails to typecheck here rather
 * than silently producing a key the canvas-side panel can't share.
 */
const VERTEX_STATUS_KEY: Record<VertexResultStatusENUM, VertexStatus | undefined> = {
  [VertexResultStatusENUM.PENDING]: 'pending',
  [VertexResultStatusENUM.BUILDING]: 'building',
  [VertexResultStatusENUM.BUILT]: 'built',
  [VertexResultStatusENUM.FAILED]: 'failed',
  [VertexResultStatusENUM.FAILED_HANDLED]: 'failed-handled',
  [VertexResultStatusENUM.CANCELLED]: 'cancelled',
  [VertexResultStatusENUM.SKIPPED]: 'skipped',
  [VertexResultStatusENUM.CACHED]: 'cached',
  // No 'timed-out' member in the browser-side vocabulary.
  [VertexResultStatusENUM.TIMED_OUT]: undefined,
};

/**
 * Skip reasons are closed-union WIRE values, not user-facing copy — render
 * them through these keys instead of printing the slug. Exhaustive Record, so
 * adding a member to `VertexSkipReason` fails typecheck until it is translated.
 */
const SKIP_REASON_KEY: Record<VertexSkipReason, string> = {
  'upstream-failed': 'snapshotInspector.skipReason.upstream-failed',
  'upstream-cancelled': 'snapshotInspector.skipReason.upstream-cancelled',
  'reused-from-prior-run': 'snapshotInspector.skipReason.reused-from-prior-run',
  'conditional-branch-not-taken': 'snapshotInspector.skipReason.conditional-branch-not-taken',
};

/**
 * How many iteration pills we are willing to put in the DOM at once.
 *
 * The engine caps a loop at RUNNER_MAX_LOOP_ITEMS (10_000) items, so the
 * unbounded `Array.from({ length: iterationTotal })` this replaces could render
 * thousands of `<button>`s into a 480px panel. Real loops are small, so pills
 * stay for the common case; anything larger gets prev/next plus a numeric jump
 * box, which is O(1) in the DOM regardless of iteration count.
 */
const MAX_ITERATION_PILLS = 24;

/** How long the "Copied" confirmation stays up. */
const COPIED_INDICATOR_MS = 2000;

const TAB_IDS = ['details', 'steps', 'artifacts'] as const;

interface Props {
  orgId: string;
  flowRunId: string;
  /** The row that was opened. */
  vertexResult: FlowRunVertexResultRow;
  /** All rows of the run: the other iterations of a loop are found here. */
  vertexResults: readonly FlowRunVertexResultRow[];
  displayName: string;
  /** The loop that the row belongs to; only for a step that has rows of several loops. */
  loopName?: string;
  /**
   * The vertex's config data as authored in the flow's snapshotted graph
   * (`FlowGraph.nodes[].data`) — the same shape `ComponentNode`/
   * `ReadOnlyComponentNode` read `modelSource`/`tier`/`versionPin` from.
   * Undefined when the vertex isn't present in the snapshot (shouldn't
   * normally happen since this panel only opens for a selected vertex).
   */
  vertexNodeData?: Record<string, unknown>;
  onClose: () => void;
}

const JsonView = memo(function JsonView({ value }: { value: unknown }) {
  const { t } = useTranslation('runs');
  const pushAlert = useAlertStore((s) => s.push);
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    },
    [],
  );

  // WEB-SEC-005 DiD — svc is authoritative for redacting vertex I/O (tracked
  // separately as the svc cross-package flag); this is a belt-and-suspenders
  // client-side pass, applied once and reused for both display and the copy
  // action so copy can never leak more than the DOM already shows.
  const text = JSON.stringify(redactRunPayload(value), null, 2);

  const reportCopyFailure = () => {
    setCopied(false);
    pushAlert({ variant: 'error', title: t('snapshotInspector.copyFailed') });
  };

  const handleCopy = () => {
    // `navigator.clipboard` is undefined in insecure contexts (plain HTTP,
    // restricted webviews), so the old `void navigator.clipboard.writeText(…)`
    // threw a synchronous TypeError out of the click handler — and a rejected
    // write (permission denied) was discarded by the `void`. Either way the
    // user was told nothing. Detect both and surface them.
    if (!navigator.clipboard) {
      reportCopyFailure();
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        if (resetTimer.current !== null) clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => setCopied(false), COPIED_INDICATOR_MS);
      })
      .catch(reportCopyFailure);
  };

  return (
    <div className="group relative">
      <pre className="max-h-72 overflow-auto rounded bg-muted/40 p-2 font-mono text-[11px] leading-tight">
        {text}
      </pre>
      <div className="absolute right-1 top-1 flex items-center gap-1">
        {copied && (
          <span
            role="status"
            className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white"
          >
            {t('snapshotInspector.copied')}
          </span>
        )}
        <IconButton
          onClick={handleCopy}
          aria-label={t('snapshotInspector.copy')}
          // The confirmation has to stay visible after the pointer leaves.
          className={cn('transition', copied ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}
        >
          {copied ? <Check data-slot="icon" size={12} /> : <Copy data-slot="icon" size={12} />}
        </IconButton>
      </div>
    </div>
  );
});

/**
 * Loop-iteration selector. Pills for a small loop (the common case — one
 * click, no typing); prev/next + a numeric jump box once the pill count would
 * stop being a selector and start being a wall. See `MAX_ITERATION_PILLS`.
 */
function IterationSelector({
  loopName,
  total,
  selected,
  onSelect,
}: {
  loopName?: string;
  total: number;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation('runs');
  return (
    <div
      role="group"
      aria-label={loopName ? t('snapshotInspector.iteration.inLoop', { name: loopName }) : t('snapshotInspector.iteration.label')}
      className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2"
    >
      <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-muted-fg">
        {t('snapshotInspector.iteration.label')}
      </span>
      {loopName && (
        <span className="mr-1 text-[11px] font-medium text-fg">{t('inspect.iterationDrawer.title', { name: loopName })}</span>
      )}
      {total <= MAX_ITERATION_PILLS ? (
        Array.from({ length: total }, (_, i) => (
          // eslint-disable-next-line no-restricted-syntax -- aria-pressed iteration-selector pill; no intent-button covers a numbered pill selector
          <button
            key={i}
            type="button"
            aria-pressed={selected === i}
            onClick={() => onSelect(i)}
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-medium transition',
              selected === i
                ? 'bg-primary text-primary-fg'
                : 'bg-muted text-muted-fg hover:bg-muted/70',
            )}
          >
            {i + 1}
          </button>
        ))
      ) : (
        <IterationJump total={total} selected={selected} onSelect={onSelect} />
      )}
      <span className="ml-1 text-[10px] text-muted-fg">
        {t('snapshotInspector.iteration.of', { total })}
      </span>
    </div>
  );
}

function IterationJump({
  total,
  selected,
  onSelect,
}: {
  total: number;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation('runs');
  // The box is 1-based and free-typed, so it holds its own draft string:
  // clearing it mid-edit must not snap the selection back to iteration 1.
  const [draft, setDraft] = useState(String(selected + 1));
  const [lastSelected, setLastSelected] = useState(selected);
  if (lastSelected !== selected) {
    // Selection moved from outside the box (prev/next). Re-sync during render
    // rather than in an effect, so no frame ever paints a stale number.
    setLastSelected(selected);
    setDraft(String(selected + 1));
  }

  // Commit the free-typed draft to a real selection — called on blur/Enter
  // ONLY, never per keystroke. Committing on every keystroke made typing an
  // out-of-range value (`999` into a 100-item loop) snap the box to the clamp
  // mid-edit AND fire a payload fetch on each digit. Parse, clamp to
  // [0, total-1], fetch that iteration, then re-sync the box to the committed
  // (clamped) value; an unparseable/blank draft is discarded back to the
  // current selection.
  const commit = () => {
    const parsed = readNumber(draft, { whole: true });
    if (parsed === undefined || Number.isNaN(parsed)) {
      setDraft(String(selected + 1));
      return;
    }
    const clamped = Math.min(Math.max(parsed - 1, 0), total - 1);
    onSelect(clamped);
    // The render-time sync above only re-syncs the box when `selected` actually
    // changes, so a no-op clamp (draft already resolves to the current
    // iteration) must be reflected here too.
    setDraft(String(clamped + 1));
  };

  return (
    <>
      <IconButton
        aria-label={t('snapshotInspector.iteration.prev')}
        disabled={selected <= 0}
        onClick={() => onSelect(selected - 1)}
      >
        <ChevronLeft data-slot="icon" size={12} />
      </IconButton>
      <Input
        type="number"
        data-acts-at-once
        min={1}
        max={total}
        value={draft}
        aria-label={t('snapshotInspector.iteration.jump')}
        // Hold the free-typed draft while editing; commit only on blur or Enter
        // so an out-of-range value doesn't snap the box or fetch mid-typing.
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
        className="w-24"
      />
      <IconButton
        aria-label={t('snapshotInspector.iteration.next')}
        disabled={selected >= total - 1}
        onClick={() => onSelect(selected + 1)}
      >
        <ChevronRight data-slot="icon" size={12} />
      </IconButton>
    </>
  );
}

function Section({
  title,
  defaultOpen,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen ?? true);
  return (
    <section aria-label={title} className="border-b border-border last:border-b-0">
      {/* eslint-disable-next-line no-restricted-syntax -- disclosure toggle: w-full flex row layout for collapsible section header conflicts with Catalyst button sizing; no intent-button maps to this pattern */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-fg hover:bg-muted/40"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {title}
      </button>
      {open && <div className="px-3 pb-2">{children}</div>}
    </section>
  );
}

type TabId = (typeof TAB_IDS)[number];

export function RunSnapshotInspectorPanel({
  orgId,
  flowRunId,
  vertexResult: opened,
  vertexResults,
  displayName,
  loopName,
  vertexNodeData,
  onClose,
}: Props) {
  const { t, i18n } = useTranslation(RUN_FAILURE_NAMESPACES);
  const [activeTab, setActiveTab] = useState<TabId>('details');

  // Opaque tier badge — derived from the vertex's own flow-snapshot config
  // (same source ComponentNode/ReadOnlyComponentNode read from), not from any
  // disclosure-gated data. `manifest` here is the llm component's OWN
  // manifest (looked up by componentId), separate from `displayName` above.
  const manifest = useTranslatedManifest(opened.componentId);
  const tierBadge = manifest && vertexNodeData
    ? deriveLlmTierBadge(manifest.name, vertexNodeData)
    : undefined;

  // Served-model disclosure reveal — gated on BOTH the org's modelDisclosure
  // setting AND the caller holding TIER_MODEL_DISCLOSE. Only queried at all
  // when this vertex is actually tier-routed, so non-llm/BYO vertices never
  // fire either request.
  const tierOrgConfig = useTierOrgConfig(tierBadge ? orgId : undefined);
  const canDisclosePermission = useAuthStore((s) =>
    s.hasPermission(orgId, PermissionENUM.TIER_MODEL_DISCLOSE),
  );
  const canReveal =
    Boolean(tierBadge) && tierOrgConfig.data?.modelDisclosure === true && canDisclosePermission;
  const servedModels = useServedModels(orgId, flowRunId, { enabled: canReveal });
  const servedEntry = servedModels.data?.find((s) => s.vertexId === opened.vertexId);

  // Loop iteration selector: default to opened.iterationIndex when
  // available; null for non-loop vertices (VERTEXFIX Task 6 — must NOT
  // collapse to 0, which svc's read path now treats as loop-iteration-0 and
  // 404s for a vertex that only has a NULL-keyed row). The pill selector
  // below only ever sets this to a real number, and only renders when
  // hasMultipleIterations is true (i.e. opened.iterationIndex was
  // already numeric), so selectedIteration stays null exactly when there is
  // no loop.
  const [selectedIteration, setSelectedIteration] = useState<number | null>(
    opened.iterationIndex ?? null,
  );
  const iterationTotal = opened.iterationTotal ?? null;
  const hasMultipleIterations = iterationTotal !== null && iterationTotal > 1;

  // R2 addressing: the pills below select an iteration of THIS loop, and the
  // selected row's own path tells us which loop that is. Siblings differ only in
  // the path's last segment, so we can name the pill's iteration exactly without
  // holding its row. Null (non-loop vertex, or a server predating the field)
  // falls back to plain iterationIndex addressing, which is unambiguous there.
  const selectedIterationPath = siblingIterationPath(
    opened.loopIterationPath ?? null,
    selectedIteration,
  );

  // The row of the selected iteration: all of the panel is about that one, not only its
  // input and output (web-055-01). svc sends a limited number of rows, so there may be
  // none; its input and output can be there all the same.
  const vertexResult = selectedIteration === (opened.iterationIndex ?? null)
    ? opened
    : vertexResults.find(
        (r) =>
          r.vertexId === opened.vertexId &&
          r.loopVertexId === opened.loopVertexId &&
          (selectedIterationPath !== null ? iterationPathOf(r) === selectedIterationPath : r.iterationIndex === selectedIteration),
      );
  const showIO = !vertexResult || SHOW_IO.has(vertexResult.status);

  // Cache-invalidation re-keying for the legacy input/output hooks — see
  // VERTEX_STATUS_KEY for why this is a table and not `.toLowerCase()`.
  const statusKey = VERTEX_STATUS_KEY[opened.status];

  // The legacy `/vertices/:id/input|output` endpoints are iteration-AGNOSTIC:
  // they answer for the vertex as a whole. When the panel is addressing ONE
  // iteration of a loop, falling back to them would render some OTHER
  // iteration's I/O under the selected pill — a confident lie, and worse than
  // an honest failure. `loopVertexId` (not `iterationIndex`) is the
  // authoritative loop marker here: legacy DBs also carry an
  // `iterationIndex: 0` stub row for NON-loop vertices, and those must keep
  // the fallback.
  const isLoopIteration = Boolean(opened.loopVertexId) && selectedIteration !== null;
  const canFallBackToLegacy = !isLoopIteration;

  const inputQ = useVertexInput({
    orgId,
    flowRunId,
    vertexId: opened.vertexId,
    status: statusKey,
    // Not just unused for a loop iteration — never requested, so a loop vertex
    // costs two fewer round-trips per inspect.
    enabled: showIO && canFallBackToLegacy,
  });

  const outputQ = useVertexOutput({
    orgId,
    flowRunId,
    vertexId: opened.vertexId,
    status: statusKey,
    enabled: showIO && canFallBackToLegacy,
  });

  const payloadQ = useVertexPayload({
    orgId,
    flowRunId,
    vertexId: opened.vertexId,
    iterationIndex: selectedIteration,
    loopIterationPath: selectedIterationPath,
    enabled: showIO,
  });

  // 404 means "no such payload row": svc's `findPayload` throws NotFound when
  // nothing matches the addressing, and a server predating the route answers
  // the same way. That case degrades quietly (legacy fallback where sound,
  // otherwise the empty state). EVERY OTHER status is a real failure and is
  // surfaced — previously `payloadQ.isError` was never consulted at all, so a
  // 500 on a selected iteration silently rendered a different iteration's I/O.
  const payloadRowAbsent = payloadQ.isError && httpStatusOf(payloadQ.error) === 404;
  const payloadFailed = payloadQ.isError && !payloadRowAbsent && !canFallBackToLegacy;

  const resolvedInput: unknown =
    payloadQ.data?.inputPayload !== undefined
      ? payloadQ.data.inputPayload
      : canFallBackToLegacy
        ? (inputQ.data?.input ?? null)
        : null;
  const resolvedOutput: unknown =
    payloadQ.data?.outputPayload !== undefined
      ? payloadQ.data.outputPayload
      : canFallBackToLegacy
        ? (outputQ.data?.output ?? null)
        : null;
  // Gate the spinner on the INITIAL load only (fetching with no data yet).
  // `isFetching` alone is also true during background revalidation (refocus/
  // reconnect after the 5-min staleTime), and using it would replace the
  // already-rendered payload with the "Loading…" placeholder on every quiet
  // refetch — runsnapshoti-1-3. The legacy hooks already expose `isLoading`,
  // which does not have that problem.
  const payloadInitialLoading = payloadQ.isFetching && payloadQ.data === undefined;
  const inputLoading = payloadInitialLoading || (canFallBackToLegacy && inputQ.isLoading);
  const outputLoading = payloadInitialLoading || (canFallBackToLegacy && outputQ.isLoading);
  const inputError = payloadFailed || (canFallBackToLegacy && !payloadQ.data && inputQ.isError);
  const outputError = payloadFailed || (canFallBackToLegacy && !payloadQ.data && outputQ.isError);
  const payloadPurgedAt = payloadQ.data?.payloadPurgedAt ?? null;

  // Unbilled-usage records for this vertex — LLM usage that couldn't be
  // billed (missing model) at run time. Filtered client-side since the
  // endpoint returns the whole run's dropped records.
  const droppedUsageQ = useDroppedUsage(orgId, flowRunId);
  const vertexDroppedUsage =
    droppedUsageQ.data?.filter((r) => r.vertexId === opened.vertexId) ?? [];

  // Stable per-instance ids so each tab can name the panel it controls and the
  // panel can name the tab that labels it (ARIA tabs require both directions).
  const idPrefix = useId();
  const tabDomId = (tab: TabId) => `${idPrefix}-tab-${tab}`;
  const tabPanelDomId = `${idPrefix}-tabpanel`;

  // Arrow/Home/End move the selection AND the focus — this is an
  // automatic-activation tablist, so the two stay together.
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const current = TAB_IDS.indexOf(activeTab);
    let next: TabId | undefined;
    if (e.key === 'ArrowRight') next = TAB_IDS[(current + 1) % TAB_IDS.length];
    else if (e.key === 'ArrowLeft') next = TAB_IDS[(current - 1 + TAB_IDS.length) % TAB_IDS.length];
    else if (e.key === 'Home') next = TAB_IDS[0];
    else if (e.key === 'End') next = TAB_IDS[TAB_IDS.length - 1];
    if (next === undefined) return;
    e.preventDefault();
    setActiveTab(next);
    document.getElementById(tabDomId(next))?.focus();
  };

  const skipReasonKey: string | undefined =
    vertexResult?.skipReason ? SKIP_REASON_KEY[vertexResult.skipReason] : undefined;

  return (
    <aside
      role="complementary"
      aria-label={t('snapshotInspector.title', { name: displayName })}
      className="flex h-full w-[min(480px,50%)] shrink-0 flex-col border-l border-border bg-card-bg shadow-xl"
    >
      <header className="flex items-start justify-between border-b border-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-fg">{displayName}</h2>
          <p className="font-mono text-[10px] text-muted-fg">
            {opened.vertexId}
            {vertexResult ? ` · ${vertexResult.status}` : ''}
            {vertexResult?.durationMs !== null && vertexResult?.durationMs !== undefined
              ? ` · ${vertexResult.durationMs}ms`
              : ''}
          </p>
          {tierBadge && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <TierBadge tier={tierBadge.tier} versionPin={tierBadge.versionPin} />
              {canReveal && (
                <span data-testid="served-model-reveal" className="text-[10px] text-muted-fg">
                  {servedModels.isLoading
                    ? t('snapshotInspector.servedModel.loading')
                    : servedEntry
                      ? t('snapshotInspector.servedModel.value', {
                          provider: servedEntry.servedProvider,
                          model: servedEntry.servedModel,
                        })
                      : t('snapshotInspector.servedModel.unavailable')}
                </span>
              )}
            </div>
          )}
        </div>
        <IconButton
          aria-label={t('snapshotInspector.close')}
          onClick={onClose}
          className="ml-2 shrink-0"
        >
          <X data-slot="icon" size={14} />
        </IconButton>
      </header>

      {/* Tab bar */}
      <nav
        role="tablist"
        aria-label={t('snapshotInspector.tabNav', 'Vertex tabs')}
        className="flex border-b border-border"
        onKeyDown={handleTabKeyDown}
      >
        {TAB_IDS.map((tab) => (
          // eslint-disable-next-line no-restricted-syntax -- native ARIA tabs pattern: role="tab" inside the role="tablist" above, with roving tabindex + arrow-key activation. The intent layer's <Tab> (Headless UI) carries page-scale typography and its own selected-border color, which this 480px side panel's compact strip must not inherit.
          <button
            key={tab}
            id={tabDomId(tab)}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            aria-controls={tabPanelDomId}
            // Roving tabindex: the tablist is ONE tab stop; arrows move within it.
            tabIndex={activeTab === tab ? 0 : -1}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-3 py-1.5 text-xs font-medium',
              activeTab === tab
                ? 'border-b-2 border-primary text-fg'
                : 'text-muted-fg hover:text-fg',
            )}
          >
            {tab === 'details'
              ? t('snapshotInspector.tab.details', 'Details')
              : tab === 'steps'
                ? t('steps.tab.label')
                : t('artifacts.tab.label')}
          </button>
        ))}
      </nav>

      <div
        id={tabPanelDomId}
        role="tabpanel"
        aria-labelledby={tabDomId(activeTab)}
        // Some states of the details tab (e.g. a PENDING vertex) render no
        // focusable content at all, so the panel itself must be reachable.
        tabIndex={0}
        className="flex-1 overflow-y-auto"
      >
        {/* Artifacts tab */}
        {activeTab === 'artifacts' && (
          <ArtifactsTab
            orgId={orgId}
            flowRunId={flowRunId}
            initialVertexId={opened.vertexId}
          />
        )}

        {/* Steps tab */}
        {activeTab === 'steps' && (
          <StepsTab
            orgId={orgId}
            flowRunId={flowRunId}
            selectedVertexId={opened.vertexId}
            // This panel only renders behind RunInspectPage's terminal-status
            // guard, so the run is always finished — no live SSE is needed.
            liveExpected={false}
          />
        )}

        {/* Details tab content */}
        {activeTab === 'details' && (
        <>
        {/* Loop iteration selector — visible only when vertex ran multiple iterations,
            whatever became of the selected one */}
        {(hasMultipleIterations || (loopName && iterationTotal !== null)) && (
          <IterationSelector
            loopName={loopName}
            total={iterationTotal}
            selected={selectedIteration ?? 0}
            onSelect={setSelectedIteration}
          />
        )}

        {!vertexResult && (
          <p role="status" className="px-3 pb-2 text-xs italic text-muted-fg">{t('snapshotInspector.iteration.noResult')}</p>
        )}

        {/* Actual cost row — only rendered when cost data is present on the result */}
        <div className="border-b border-border px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-fg">
            {t('snapshotInspector.column.actualCost.label')}
          </span>
          <span
            data-testid={`vertex-cost-${opened.vertexId}`}
            className="ml-2 text-xs text-fg"
          >
            {vertexResult?.costMicros !== undefined &&
            vertexResult.costMicros !== null &&
            BigInt(vertexResult.costMicros) > 0n ? (
              <span
                title={t('snapshotInspector.column.actualCost.tooltip', {
                  input: vertexResult.inputTokens ?? '0',
                  output: vertexResult.outputTokens ?? '0',
                  cacheWrite: vertexResult.cacheCreationTokens ?? '0',
                  cacheRead: vertexResult.cacheReadTokens ?? '0',
                })}
              >
                {formatUsdMicros(vertexResult.costMicros)}
                {vertexResult.usageEventId === null && (
                  <span
                    data-testid={`vertex-cost-fallback-${opened.vertexId}`}
                    title={t('snapshotInspector.column.actualCost.localFallback')}
                    className="ml-1 text-amber-500"
                    aria-label={t('snapshotInspector.column.actualCost.localFallback')}
                  >
                    ⚠
                  </span>
                )}
              </span>
            ) : (
              <>{t('snapshotInspector.column.actualCost.empty')}</>
            )}
          </span>
        </div>

        {/* Unbilled usage — LLM usage on this vertex that couldn't be billed (missing model) */}
        {vertexDroppedUsage.length > 0 && (
          <Section title={t('droppedUsage.section.title')}>
            <ul
              data-testid={`vertex-dropped-usage-${opened.vertexId}`}
              className="space-y-1 text-xs text-amber-500"
            >
              {vertexDroppedUsage.map((record) => (
                <li key={record.id}>
                  ⚠ {t('droppedUsage.section.row', {
                    input: record.inputTokens,
                    output: record.outputTokens,
                  })}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {showIO && (
          <>
            {/* Purge banner — shown when payload was deleted per retention policy */}
            {payloadPurgedAt !== null && (
              <div
                data-testid="payload-purged-banner"
                className="mx-3 mb-2 rounded border border-amber-800 bg-amber-950/40 px-3 py-2 text-xs text-amber-300"
              >
                {t('snapshotInspector.payloadPurged', {
                  date: new Date(payloadPurgedAt).toLocaleDateString(i18n.language || undefined),
                })}
              </div>
            )}

            <Section title={t('snapshotInspector.section.input')}>
              {inputLoading && (
                <p className="text-xs text-muted-fg">{t('snapshotInspector.loading')}</p>
              )}
              {inputError && (
                <p className="text-xs text-red-600">{t('snapshotInspector.loadFailed')}</p>
              )}
              {/* A purge is already explained by the banner above, so the
                  empty state is not rendered at all rather than rendered
                  empty — the old `<p>{null}</p>` left a styled blank line. */}
              {!inputLoading && !inputError && resolvedInput === null && payloadPurgedAt === null && (
                <p data-testid="vertex-input-empty" className="text-xs italic text-muted-fg">
                  {t('snapshotInspector.noInput')}
                </p>
              )}
              {!inputLoading && !inputError && resolvedInput !== null && (
                <JsonView value={resolvedInput} />
              )}
            </Section>
            <Section title={t('snapshotInspector.section.output')}>
              {outputLoading && (
                <p className="text-xs text-muted-fg">{t('snapshotInspector.loading')}</p>
              )}
              {outputError && (
                <p className="text-xs text-red-600">{t('snapshotInspector.loadFailed')}</p>
              )}
              {!outputLoading && !outputError && resolvedOutput === null && payloadPurgedAt === null && (
                <p data-testid="vertex-output-empty" className="text-xs italic text-muted-fg">
                  {t('snapshotInspector.noOutput')}
                </p>
              )}
              {!outputLoading && !outputError && resolvedOutput !== null && (
                <JsonView value={resolvedOutput} />
              )}
            </Section>
          </>
        )}

        {vertexResult?.error && (() => {
          const stepEntry = [{
            id: vertexResult.vertexId,
            data: {
              label: displayName,
              componentId: vertexNodeData?.componentId,
            },
          }];
          const manifestList = manifest ? [manifest] : [];
          const failure = runFailureOf(
            { ...vertexResult.error, details: { vertexId: vertexResult.vertexId } },
            t,
            stepEntry,
            manifestList,
          );
          const rawMsg = redactRunText(vertexResult.error.message);
          return (
            <Section title={t('snapshotInspector.section.error')} defaultOpen={true}>
              <dl className="space-y-1 text-xs">
                <div>
                  <dt className="inline text-muted-fg">{t('snapshotInspector.errorDetail.type')}:</dt>{' '}
                  <dd className="inline font-mono">{vertexResult.error.errorType}</dd>
                </div>
                <div>
                  <dt className="inline text-muted-fg">{t('snapshotInspector.errorDetail.message')}:</dt>{' '}
                  {/* WEB-SEC-005 DiD — `message` is NOT redacted svc-side, and a
                      failing HTTP connector's message is exactly where a key-bearing
                      URL lands (W4.4 review #35), so redact it client-side. */}
                  <dd className={cn('inline', 'text-red-600 dark:text-red-400')}>
                    {failure?.translated ? failure.text : rawMsg}
                  </dd>
                </div>
                {failure?.translated && failure.text !== rawMsg && (
                  <details className="pt-1">
                    <summary className="cursor-pointer text-[11px] text-muted-fg hover:text-fg">
                      {t('snapshotInspector.errorDetail.rawDetails')}
                    </summary>
                    <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 font-mono text-[11px] text-fg">
                      {rawMsg}
                    </pre>
                  </details>
                )}
                {vertexResult.error.userMessage && vertexResult.error.userMessage !== vertexResult.error.message && (
                  <div>
                    <dt className="inline text-muted-fg">{t('snapshotInspector.errorDetail.userMessage')}:</dt>{' '}
                    <dd className="inline">{redactRunText(vertexResult.error.userMessage)}</dd>
                  </div>
                )}
                {/* Older rows, and errors that svc writes itself, do not say it. */}
                {typeof vertexResult.error.retryable === 'boolean' && (
                  <div>
                    <dt className="inline text-muted-fg">{t('snapshotInspector.errorDetail.retryable')}:</dt>{' '}
                    <dd className="inline">{vertexResult.error.retryable ? t('snapshotInspector.errorDetail.yes') : t('snapshotInspector.errorDetail.no')}</dd>
                  </div>
                )}
              </dl>
            </Section>
          );
        })()}

        {vertexResult?.skipReason && (
          <Section title={t('snapshotInspector.section.skipReason')} defaultOpen={true}>
            {/* Falls back to the raw slug only if a server sends a reason
                outside the union this build knows about — better than a
                blank line, and impossible for any value in SKIP_REASON_KEY. */}
            <p className="text-xs">
              {skipReasonKey === undefined ? vertexResult.skipReason : t(skipReasonKey)}
            </p>
          </Section>
        )}

        {/* VERTEXFIX Task 4: PENDING truly hasn't started ("did not run"),
            but BUILDING/CANCELLED/SKIPPED(no reason)/TIMED_OUT all mean the
            vertex WAS attempted — "did not run" would misdescribe them, so
            they get the neutral "no output captured" fallback instead.
            BUG-QA-5 follow-up: a pendingEventSync stub takes priority over
            both — its BUILDING status is fabricated by svc's payload writer,
            not a real observation, so "no output was captured" would be just
            as misleading as "worker interrupted" was. */}
        {vertexResult && !showIO && !vertexResult.skipReason && !vertexResult.error && (
          <p className="px-3 py-4 text-xs italic text-muted-fg">
            {vertexResult.pendingEventSync === true
              ? t('snapshotInspector.pendingEventSync')
              : vertexResult.status === VertexResultStatusENUM.PENDING
                ? t('snapshotInspector.didNotRun')
                : t('snapshotInspector.noOutputCaptured')}
          </p>
        )}
        </>
        )}
      </div>
    </aside>
  );
}
