import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { cn } from '@/lib/utils';
import { IconButton } from '@/components/ui';
import { loopItemsOf } from './loopGroup';
import { loopItemOf, vertexSelectionOf, type VertexSelection } from './useRunSnapshot';

// ── Status dot colors ──────────────────────────────────────────────────────────

const STATUS_DOT_CLASS: Partial<Record<VertexResultStatusENUM, string>> = {
  [VertexResultStatusENUM.BUILT]:          'bg-emerald-500',
  [VertexResultStatusENUM.CACHED]:         'bg-blue-400',
  [VertexResultStatusENUM.FAILED]:         'bg-red-500',
  [VertexResultStatusENUM.FAILED_HANDLED]: 'bg-red-400',
  [VertexResultStatusENUM.CANCELLED]:      'bg-zinc-400',
  [VertexResultStatusENUM.SKIPPED]:        'bg-zinc-300',
  [VertexResultStatusENUM.BUILDING]:       'bg-yellow-400',
  [VertexResultStatusENUM.PENDING]:        'bg-zinc-200',
  [VertexResultStatusENUM.TIMED_OUT]:      'bg-orange-500',
};

// ── Types ──────────────────────────────────────────────────────────────────────

export interface LoopIterationDrawerProps {
  loopVertexId: string;
  displayName: string;
  /** What the canvas calls a step (web-920-04). */
  nameOf: (vertexId: string) => string;
  /** All vertex results for this run — filtered internally by loopVertexId. */
  vertexResults: FlowRunVertexResultDTO[];
  /**
   * Emits the clicked row's full identity, not just its index. A nested loop's
   * rows share an `iterationIndex`, so the index alone cannot tell the page
   * WHICH row was clicked — see `VertexSelection`.
   */
  onSelectVertex: (selection: VertexSelection) => void;
  onClose: () => void;
}

type ViewMode = 'single' | 'all';

const ALL_PAGE_SIZE = 25;

// ── Result row ─────────────────────────────────────────────────────────────────

interface ResultRowProps {
  result: FlowRunVertexResultDTO;
  label: string;
  onClick: () => void;
}

function ResultRow({ result, label, onClick }: ResultRowProps) {
  const { t } = useTranslation('runs');
  const dotClass = STATUS_DOT_CLASS[result.status] ?? 'bg-zinc-300';
  return (
    // eslint-disable-next-line no-restricted-syntax -- full-width list-row: w-full flex layout conflicts with Catalyst button's inline-flex items-baseline sizing
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
    >
      <span
        className={cn('h-2 w-2 shrink-0 rounded-full', dotClass)}
        aria-hidden="true"
      />
      <span className="flex-1 truncate font-medium text-fg">{label}</span>
      {result.durationMs != null && (
        <span className="shrink-0 text-[10px] text-muted-fg">
          {t('inspect.iterationDrawer.durationMs', { ms: result.durationMs })}
        </span>
      )}
    </button>
  );
}

// ── Iteration section header ───────────────────────────────────────────────────

interface IterationHeaderProps {
  index: number;
  total: number;
  /**
   * Full iteration path, rendered only when the displayed index alone would be
   * ambiguous (a nested loop repeats its innermost index across outer
   * iterations, so several headings would otherwise read identically). Null
   * keeps the heading byte-identical to its pre-R2 form for every flat loop.
   */
  path?: string | null;
}

function IterationHeader({ index, total, path = null }: IterationHeaderProps) {
  const { t } = useTranslation('runs');
  return (
    <div className="sticky top-0 z-10 border-b border-border bg-muted/80 px-3 py-1.5 text-[11px] font-semibold text-muted-fg backdrop-blur-sm">
      {t('inspect.iterationDrawer.iterationLabel', { index: index + 1, total })}
      {path != null && (
        <span className="ml-1 font-normal">
          {t('inspect.iterationDrawer.iterationPath', { path })}
        </span>
      )}
    </div>
  );
}

// ── Main drawer ────────────────────────────────────────────────────────────────

/**
 * A side panel that opens when the user clicks a LoopGroupNode in RunInspectCanvas.
 * Shows iteration-grouped vertex results with single/all view mode toggle and
 * prev/next iteration navigation in single mode.
 */
export function LoopIterationDrawer({
  loopVertexId,
  displayName,
  nameOf,
  vertexResults,
  onSelectVertex,
  onClose,
}: LoopIterationDrawerProps) {
  const { t } = useTranslation('runs');
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [allPage, setAllPage] = useState(0);

  // Filter to only this loop's body results
  const loopResults = useMemo(
    () => vertexResults.filter((r) => r.loopVertexId === loopVertexId),
    [vertexResults, loopVertexId],
  );

  // Group by ITERATION PATH, not index (R2) — memoized so the Map is not
  // rebuilt on every render. Under a nested loop every row here carries the
  // innermost index only, so `iterationIndex` repeats across outer iterations
  // and grouping on it silently merged distinct iterations (and undercounted
  // them). The path is injective, so each real iteration gets its own group.
  // Rows with no path fall back to the index, which is what a flat loop's path
  // is anyway — so non-nested behavior is unchanged. A step in several loops has the
  // tag of the loop in its path; without it, it joins the other steps of its item.
  const byIteration = useMemo(() => {
    const m = new Map<string, { displayIndex: number; path: string; rows: FlowRunVertexResultDTO[] }>();
    for (const r of loopResults) {
      const displayIndex = r.iterationIndex ?? 0;
      const path = loopItemOf(r) ?? String(displayIndex);
      const existing = m.get(path);
      if (existing) existing.rows.push(r);
      else m.set(path, { displayIndex, path, rows: [r] });
    }
    return m;
  }, [loopResults]);

  // Iteration groups in execution order. Sorting on the path's numeric segments
  // (rather than the raw string) keeps '2' before '10' and orders nested
  // iterations outermost-first — a lexical sort would not.
  const iterationGroups = useMemo(
    () =>
      Array.from(byIteration.values()).sort((a, b) => {
        const as = a.path.split('.').map(Number);
        const bs = b.path.split('.').map(Number);
        for (let i = 0; i < Math.max(as.length, bs.length); i += 1) {
          const d = (as[i] ?? -1) - (bs[i] ?? -1);
          if (d !== 0) return d;
        }
        return 0;
      }),
    [byIteration],
  );
  // What the loop itself gave, e.g. the errors of all its items. In another loop it has
  // a row for each item of that one, which is where these are listed.
  const ownResult = vertexResults.find((r) => r.vertexId === loopVertexId && !r.loopVertexId);
  const totalOf = (rows: readonly FlowRunVertexResultDTO[]) => rows[0]?.iterationTotal ?? iterationGroups.length;
  // A nested loop produces several groups per displayed index, so the index
  // alone is an ambiguous heading — surface the path alongside it in that case.
  const hasAmbiguousDisplayIndex = useMemo(
    () => new Set(iterationGroups.map((g) => g.displayIndex)).size !== iterationGroups.length,
    [iterationGroups],
  );

  const handlePrev = () => {
    if (selectedIndex > 0) setSelectedIndex((i) => i - 1);
  };
  const handleNext = () => {
    if (selectedIndex < iterationGroups.length - 1) setSelectedIndex((i) => i + 1);
  };

  // Clamp selectedIndex to valid range. It is a position in `iterationGroups`,
  // not an iterationIndex — those diverge as soon as the loop is nested.
  const clampedIndex = Math.min(selectedIndex, Math.max(0, iterationGroups.length - 1));
  const currentGroup = iterationGroups[clampedIndex];
  const currentIterIdx = currentGroup?.displayIndex ?? 0;
  const currentResults = currentGroup?.rows ?? [];

  return (
    <div
      className="flex h-full w-80 shrink-0 flex-col overflow-hidden border-l border-border bg-card-bg shadow-xl"
      role="complementary"
      aria-label={t('inspect.iterationDrawer.title', { name: displayName })}
    >
      {/* Header */}
      <div className="flex items-start justify-between border-b border-border px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-fg">
            {t('inspect.iterationDrawer.title', { name: displayName })}
          </div>
          <div className="text-[11px] text-muted-fg">
            {t('inspect.iterationDrawer.subtitle', { count: loopItemsOf(loopResults).total })}
          </div>
        </div>
        <IconButton
          aria-label={t('inspect.iterationDrawer.close')}
          onClick={onClose}
          className="pointer-events-auto ml-2 shrink-0"
        >
          <X data-slot="icon" size={16} />
        </IconButton>
      </div>

      {ownResult && (
        <div className="shrink-0 border-b border-border px-2 py-1">
          <ResultRow
            result={ownResult}
            label={t('inspect.iterationDrawer.own')}
            onClick={() => onSelectVertex(vertexSelectionOf(ownResult))}
          />
        </div>
      )}

      {/* View mode toggle */}
      <div className="flex shrink-0 gap-1 border-b border-border px-3 py-2">
        {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented view-mode toggle; no intent-button covers a custom indigo pill selector */}
        <button
          type="button"
          aria-pressed={viewMode === 'single'}
          onClick={() => setViewMode('single')}
          className={cn(
            'rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400',
            viewMode === 'single'
              ? 'bg-indigo-500 text-white'
              : 'bg-muted text-muted-fg hover:text-fg',
          )}
        >
          {t('inspect.iterationDrawer.single')}
        </button>
        {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented view-mode toggle; no intent-button covers a custom indigo pill selector */}
        <button
          type="button"
          aria-pressed={viewMode === 'all'}
          onClick={() => setViewMode('all')}
          className={cn(
            'rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400',
            viewMode === 'all'
              ? 'bg-indigo-500 text-white'
              : 'bg-muted text-muted-fg hover:text-fg',
          )}
        >
          {t('inspect.iterationDrawer.all')}
        </button>
      </div>

      {/* Single mode: prev/next nav + results for one iteration */}
      {viewMode === 'single' && (
        <>
          <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-1.5">
            <IconButton
              onClick={handlePrev}
              disabled={clampedIndex === 0}
              aria-label={t('inspect.iterationDrawer.prev')}
            >
              <ChevronLeft data-slot="icon" size={16} />
            </IconButton>
            <span className="text-[11px] font-medium text-fg">
              {t('inspect.iterationDrawer.iterationLabel', {
                index: currentIterIdx + 1,
                total: totalOf(currentResults),
              })}
              {hasAmbiguousDisplayIndex && currentGroup && (
                <span className="ml-1 font-normal text-muted-fg">
                  {t('inspect.iterationDrawer.iterationPath', { path: currentGroup.path })}
                </span>
              )}
            </span>
            <IconButton
              onClick={handleNext}
              disabled={clampedIndex >= iterationGroups.length - 1}
              aria-label={t('inspect.iterationDrawer.next')}
            >
              <ChevronRight data-slot="icon" size={16} />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
            {currentResults.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-fg">
                {t('inspect.iterationDrawer.noResults')}
              </p>
            ) : (
              currentResults.map((r) => (
                <ResultRow
                  key={r.flowRunVertexResultId}
                  result={r}
                  label={nameOf(r.vertexId)}
                  // Emit the ROW's own identity rather than the group heading —
                  // the row knows its exact path, the heading only its index.
                  onClick={() => onSelectVertex(vertexSelectionOf(r))}
                />
              ))
            )}
          </div>
        </>
      )}

      {/* All mode: paginated iterations stacked */}
      {viewMode === 'all' && (() => {
        const totalGroups = iterationGroups.length;
        const totalPages = Math.max(1, Math.ceil(totalGroups / ALL_PAGE_SIZE));
        const clampedPage = Math.min(allPage, totalPages - 1);
        const start = clampedPage * ALL_PAGE_SIZE;
        const pageGroups = iterationGroups.slice(start, start + ALL_PAGE_SIZE);
        const from = totalGroups === 0 ? 0 : start + 1;
        const to = Math.min(totalGroups, start + ALL_PAGE_SIZE);
        return (
          <>
            {totalGroups > ALL_PAGE_SIZE && (
              <div
                className="flex shrink-0 items-center justify-between border-b border-border px-3 py-1.5"
                data-testid="iteration-pagination"
              >
                <IconButton
                  onClick={() => setAllPage((p) => Math.max(0, p - 1))}
                  disabled={clampedPage === 0}
                  aria-label={t('inspect.iterationDrawer.prevPage')}
                >
                  <ChevronLeft data-slot="icon" size={16} />
                </IconButton>
                <span className="text-[11px] font-medium tabular-nums text-fg">
                  {t('inspect.iterationDrawer.pageRange', { from, to, total: totalGroups })}
                </span>
                <IconButton
                  onClick={() => setAllPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={clampedPage >= totalPages - 1}
                  aria-label={t('inspect.iterationDrawer.nextPage')}
                >
                  <ChevronRight data-slot="icon" size={16} />
                </IconButton>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {totalGroups === 0 ? (
                <p className="px-3 py-4 text-xs text-muted-fg">
                  {t('inspect.iterationDrawer.noResults')}
                </p>
              ) : (
                pageGroups.map((group) => (
                  <div key={group.path}>
                    <IterationHeader
                      index={group.displayIndex}
                      total={totalOf(group.rows)}
                      path={hasAmbiguousDisplayIndex ? group.path : null}
                    />
                    <div className="px-2 py-1">
                      {group.rows.map((r) => (
                        <ResultRow
                          key={r.flowRunVertexResultId}
                          result={r}
                          label={nameOf(r.vertexId)}
                          onClick={() => onSelectVertex(vertexSelectionOf(r))}
                        />
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        );
      })()}
    </div>
  );
}
