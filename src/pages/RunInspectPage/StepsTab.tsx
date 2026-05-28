import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { useRunStepsTrace } from '@/api/runs/useRunStepsTrace';
import { resolveRenderer } from './StepsTab/renderers/registry';
// Ensure side-effect renderer registrations are applied.
import './StepsTab/renderers/index';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Plain-render performance starts degrading above this threshold. Spec 5
// deferred virtualization (no @tanstack/react-virtual dep yet); track as a
// Phase 3 follow-up when Agent workloads start emitting traces this large.
// TODO(spec-5-followup): install @tanstack/react-virtual and virtualize
// BlockList when blocks.length > KNOWN_PERFORMANCE_THRESHOLD.
const KNOWN_PERFORMANCE_THRESHOLD = 200;

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface Props {
  orgId: string;
  flowRunId: string;
  /** When provided, pre-filters blocks to this vertex. User can toggle "show all". */
  selectedVertexId?: string | null;
  /**
   * Whether the viewed run might still be live. RunInspectPage only mounts this
   * tab after its terminal-status guard, so it passes `false` to skip the
   * (useless) second SSE subscription. Defaults to `true` for any future live
   * caller. See useRunStepsTrace for the full rationale.
   */
  liveExpected?: boolean;
}

// ---------------------------------------------------------------------------
// StepsTab
// ---------------------------------------------------------------------------

export const StepsTab: React.FC<Props> = ({
  orgId,
  flowRunId,
  selectedVertexId,
  liveExpected = true,
}) => {
  const { t } = useTranslation('runs');
  const { blocks, status, malformedLineCount, showAllVertices, toggleShowAll } =
    useRunStepsTrace(orgId, flowRunId, selectedVertexId ?? undefined, liveExpected);

  useEffect(() => {
    if (blocks.length > KNOWN_PERFORMANCE_THRESHOLD) {
      console.warn(`StepsTab: rendering ${blocks.length} blocks unvirtualized — perf may degrade`);
    }
  }, [blocks.length]);

  // -----------------------------------------------------------------------
  // Status-driven states
  // -----------------------------------------------------------------------

  if (status === 'loading') {
    return (
      <div className="px-3 py-4 text-xs text-muted-fg">{t('steps.loading.fetching')}</div>
    );
  }

  if (status === 'error') {
    return (
      <div className="px-3 py-4 text-xs text-red-600">{t('steps.error.fetchFailed')}</div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div className="px-3 py-6 text-center">
        <p className="text-sm font-medium text-fg">{t('steps.empty.heading')}</p>
        <p className="mt-1 text-xs text-muted-fg">{t('steps.empty.notRetained')}</p>
      </div>
    );
  }

  if (blocks.length === 0) {
    return (
      <div className="px-3 py-6 text-center">
        <p className="text-sm font-medium text-fg">{t('steps.empty.heading')}</p>
        <p className="mt-1 text-xs text-muted-fg">{t('steps.empty.body')}</p>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Active content
  // -----------------------------------------------------------------------

  const effectiveVertexId = showAllVertices ? undefined : (selectedVertexId ?? undefined);

  return (
    <div className="flex flex-col gap-2 px-3 py-2">
      {/* Filter + live indicator header */}
      <header className="flex items-center justify-between">
        <div className="text-xs text-muted-fg">
          {effectiveVertexId
            ? t('steps.filter.pill', { vertex: effectiveVertexId, count: blocks.length })
            : t('steps.filter.allSummary', { count: blocks.length })}
        </div>
        <div className="flex items-center gap-2">
          {/* Toggle button — only shown when a vertex is selected */}
          {selectedVertexId && (
            <button
              type="button"
              onClick={toggleShowAll}
              className="text-xs text-primary underline hover:no-underline"
            >
              {showAllVertices
                ? t('steps.filter.pill', { vertex: selectedVertexId, count: 0 })
                : t('steps.filter.clear')}
            </button>
          )}
          {/* Live streaming indicator */}
          {status === 'live' && (
            <span className="flex items-center gap-1 text-xs text-green-500">
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full bg-green-500 animate-pulse"
              />
              {t('steps.tab.streaming')}
            </span>
          )}
        </div>
      </header>

      {/* Malformed-line warning */}
      {malformedLineCount > 0 && (
        <p role="alert" className="text-xs text-amber-600">
          {t('steps.error.malformedLines', { count: malformedLineCount })}
        </p>
      )}

      {/* Block list — plain render; virtualize when Phase 3 ships */}
      <BlockList blocks={blocks} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// BlockList
// ---------------------------------------------------------------------------

interface BlockListProps {
  blocks: VertexContentBlockEvent[];
}

const BlockList: React.FC<BlockListProps> = ({ blocks }) => (
  <div className="space-y-1.5">
    {blocks.map((b, i) => {
      const Renderer = resolveRenderer(b.block);
      return (
        <Renderer
          key={`${b.vertexId}-${b.ts}-${i}`}
          block={b.block}
          vertexId={b.vertexId}
          ts={b.ts}
        />
      );
    })}
  </div>
);
