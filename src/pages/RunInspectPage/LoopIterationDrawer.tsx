import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { cn } from '@/lib/utils';
import { IconButton } from '@/components/ui';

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
  /** All vertex results for this run — filtered internally by loopVertexId. */
  vertexResults: FlowRunVertexResultDTO[];
  onSelectVertex: (vertexId: string, iterationIndex: number) => void;
  onClose: () => void;
}

type ViewMode = 'single' | 'all';

// ── Result row ─────────────────────────────────────────────────────────────────

interface ResultRowProps {
  result: FlowRunVertexResultDTO;
  onClick: () => void;
}

function ResultRow({ result, onClick }: ResultRowProps) {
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
      <span className="flex-1 truncate font-medium text-fg">{result.componentId}</span>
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
}

function IterationHeader({ index, total }: IterationHeaderProps) {
  const { t } = useTranslation('runs');
  return (
    <div className="sticky top-0 z-10 border-b border-border bg-muted/80 px-3 py-1.5 text-[11px] font-semibold text-muted-fg backdrop-blur-sm">
      {t('inspect.iterationDrawer.iterationLabel', { index: index + 1, total })}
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
  vertexResults,
  onSelectVertex,
  onClose,
}: LoopIterationDrawerProps) {
  const { t } = useTranslation('runs');
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Filter to only this loop's body results
  const loopResults = useMemo(
    () => vertexResults.filter((r) => r.loopVertexId === loopVertexId),
    [vertexResults, loopVertexId],
  );

  // Group by iteration index — memoized so the Map is not rebuilt on every render
  const byIteration = useMemo(() => {
    const m = new Map<number, FlowRunVertexResultDTO[]>();
    for (const r of loopResults) {
      const idx = r.iterationIndex ?? 0;
      const existing = m.get(idx) ?? [];
      existing.push(r);
      m.set(idx, existing);
    }
    return m;
  }, [loopResults]);

  // Sorted iteration indices
  const iterationIndices = useMemo(
    () => Array.from(byIteration.keys()).sort((a, b) => a - b),
    [byIteration],
  );
  const totalIterations = loopResults[0]?.iterationTotal ?? iterationIndices.length;

  const handlePrev = () => {
    if (selectedIndex > 0) setSelectedIndex((i) => i - 1);
  };
  const handleNext = () => {
    if (selectedIndex < iterationIndices.length - 1) setSelectedIndex((i) => i + 1);
  };

  // Clamp selectedIndex to valid range
  const clampedIndex = Math.min(selectedIndex, Math.max(0, iterationIndices.length - 1));
  const currentIterIdx = iterationIndices[clampedIndex] ?? 0;
  const currentResults = byIteration.get(currentIterIdx) ?? [];

  return (
    <div
      className="absolute right-0 top-0 z-20 flex h-full w-80 flex-col overflow-hidden border-l border-border bg-card-bg shadow-xl"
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
            {t('inspect.iterationDrawer.subtitle', { count: totalIterations })}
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
                total: totalIterations,
              })}
            </span>
            <IconButton
              onClick={handleNext}
              disabled={clampedIndex >= iterationIndices.length - 1}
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
                  onClick={() => onSelectVertex(r.vertexId, currentIterIdx)}
                />
              ))
            )}
          </div>
        </>
      )}

      {/* All mode: all iterations stacked */}
      {viewMode === 'all' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {iterationIndices.length === 0 ? (
            <p className="px-3 py-4 text-xs text-muted-fg">
              {t('inspect.iterationDrawer.noResults')}
            </p>
          ) : (
            iterationIndices.map((iterIdx) => {
              const iterResults = byIteration.get(iterIdx) ?? [];
              return (
                <div key={iterIdx}>
                  <IterationHeader index={iterIdx} total={totalIterations} />
                  <div className="px-2 py-1">
                    {iterResults.map((r) => (
                      <ResultRow
                        key={r.flowRunVertexResultId}
                        result={r}
                        onClick={() => onSelectVertex(r.vertexId, iterIdx)}
                      />
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
