import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { useRunStepsTrace } from '@/api/runs/useRunStepsTrace';
import { ErrorState, SecondaryButton } from '@/components/ui';
import { httpStatusOf, messageFor, structuredServerCodeOf } from '@/lib/httpError';
import { resolveRenderer } from './renderers/registry';
// Ensure side-effect renderer registrations are applied.
import './renderers/index';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Plain-render performance starts degrading above this many blocks. Virtualization
// is a deferred Phase 3 follow-up (no @tanstack/react-virtual dep yet); until then
// we cap the rendered block count so an Agent run that emits tens of thousands
// of content blocks can't lock the tab (or the whole page) by mounting that many
// renderer components at once. The user is told how many are hidden, and gets as
// many more with each click.
// TODO(spec-5-followup): install @tanstack/react-virtual, virtualize BlockList, and
// remove this cap.
const MAX_RENDERED_BLOCKS = 200;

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
  const { t } = useTranslation(['runs', 'common', 'errors']);
  const [shown, setShown] = useState(MAX_RENDERED_BLOCKS);
  const { blocks, status, malformedLineCount, showAllVertices, toggleShowAll, error, triesAgainInSeconds, retry } =
    useRunStepsTrace(orgId, flowRunId, selectedVertexId ?? undefined, liveExpected);

  // -----------------------------------------------------------------------
  // Status-driven states
  // -----------------------------------------------------------------------

  const why = () => {
    if (structuredServerCodeOf(error) !== 'STEP_TRACE_BUSY') return messageFor(error, t);
    return httpStatusOf(error) === 429 ? t('steps.error.tooMany') : t('steps.error.serverBusy');
  };

  if (status === 'loading') {
    return triesAgainInSeconds === undefined ? (
      <div className="px-3 py-4 text-xs text-muted-fg">{t('steps.loading.fetching')}</div>
    ) : (
      <div role="status" className="px-3 py-4 text-xs text-muted-fg">
        {why()} {t('steps.loading.triesAgain', { seconds: triesAgainInSeconds })}
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="px-3 py-4">
        <ErrorState
          title={t('steps.error.fetchFailed')}
          description={why()}
          action={<SecondaryButton type="button" onClick={retry}>{t('common:actions.retry')}</SecondaryButton>}
        />
      </div>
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

  const showAllToggle = selectedVertexId && (
    // eslint-disable-next-line no-restricted-syntax -- text-link style toggle (underline/hover:no-underline); CancelButton (plain) does not produce an underlined text link
    <button
      type="button"
      onClick={toggleShowAll}
      className="text-xs text-primary underline hover:no-underline"
    >
      {/* F2: this is an ACTION button, not a status pill — steps.filter.pill
          is the status-summary string (vertex + real block count) used in
          the header above; reusing it here previously fabricated `count: 0`.
          steps.filter.showFiltered is a dedicated action label. */}
      {showAllVertices
        ? t('steps.filter.showFiltered', { vertex: selectedVertexId })
        : t('steps.filter.clear')}
    </button>
  );

  if (blocks.length === 0) {
    // F1: when EVERY JSONL line in the trace artifact fails to parse, the
    // replay path returns blocks=[] with malformedLineCount>0 — the artifact
    // existed but was corrupt/dropped, which is a materially different story
    // than "this run genuinely emitted nothing yet". Surface that instead of
    // (silently) falling through to the generic empty state below.
    if (malformedLineCount > 0) {
      return (
        <div className="px-3 py-6 text-center">
          <p className="text-sm font-medium text-fg">{t('steps.empty.heading')}</p>
          <p role="alert" className="mt-1 text-xs text-amber-600">
            {t('steps.error.malformedLines', { count: malformedLineCount })}
          </p>
          <div className="mt-2">{showAllToggle}</div>
        </div>
      );
    }
    return (
      <div className="px-3 py-6 text-center">
        {selectedVertexId && !showAllVertices ? (
          <p className="text-xs text-muted-fg">{t('steps.empty.vertex')}</p>
        ) : (
          <>
            <p className="text-sm font-medium text-fg">{t('steps.empty.heading')}</p>
            <p className="mt-1 text-xs text-muted-fg">{t('steps.empty.body')}</p>
          </>
        )}
        <div className="mt-2">{showAllToggle}</div>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Active content
  // -----------------------------------------------------------------------

  const effectiveVertexId = showAllVertices ? undefined : (selectedVertexId ?? undefined);

  // Cap the rendered blocks (no virtualization yet). When over the cap,
  // render only the LAST N (WEB-BUG-013 — the tail carries the terminal
  // error / final answer, the most important part of a long agent run;
  // slicing the head instead hides it with no indication it's gone) and
  // surface a localized "showing last N of M" notice.
  const isTruncated = blocks.length > shown;
  const renderedBlocks = isTruncated ? blocks.slice(-shown) : blocks;
  // F3: VertexContentBlockEvent carries no stable per-block sequence id, so
  // BlockList keys off this ABSOLUTE offset of the rendered window's start
  // within the full `blocks` array (0 when untruncated). `blocks` only ever
  // grows by appending, so a given block's absolute index — and therefore
  // its key — never changes as later blocks arrive, even as the tail-`slice`
  // window keeps sliding forward. Without this, keying on the window-relative
  // index alone shifts every retained row's key on each new block, forcing
  // React to remount all ~200 renderers and drop their local state.
  const renderedOffset = blocks.length - renderedBlocks.length;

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
          {showAllToggle}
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

      {/* Truncation notice — cap until virtualization (Phase 3) ships */}
      {isTruncated && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="text-xs text-amber-600">
            {t('steps.truncated', { shown, total: blocks.length })}
          </p>
          <SecondaryButton type="button" onClick={() => setShown(shown + MAX_RENDERED_BLOCKS)}>
            {t('steps.showEarlier')}
          </SecondaryButton>
        </div>
      )}

      {/* Block list — plain render, capped; virtualize when Phase 3 ships */}
      <BlockList blocks={renderedBlocks} offset={renderedOffset} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// BlockList
// ---------------------------------------------------------------------------

interface BlockListProps {
  blocks: VertexContentBlockEvent[];
  /** Absolute index (into the full, untruncated blocks array) of blocks[0] — see F3 comment above. */
  offset: number;
}

const BlockList: React.FC<BlockListProps> = ({ blocks, offset }) => {
  const { t } = useTranslation('runs');
  return (
    <div className="space-y-1.5">
      {blocks.map((b, i) => {
        const Renderer = resolveRenderer(b.block);
        return (
          <div key={`${b.vertexId}-${b.ts}-${offset + i}`}>
            <Renderer block={b.block} vertexId={b.vertexId} ts={b.ts} />
            {b.block.shortened && (
              <p className="pl-3 text-xs text-muted-fg">
                {t('steps.shortened', { size: Math.ceil(b.block.shortened.originalBytes / 1024) })}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};
