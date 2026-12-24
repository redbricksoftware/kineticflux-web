import { useState, useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { SecondaryButton } from '@/components/ui';
import type { LogEntry } from '@/api/runs/useRunEvents';

interface LogPanelProps {
  logs?: LogEntry[];
  selectedVertexId?: string | null;
}

const LEVEL_COLORS: Record<string, string> = {
  debug: 'text-gray-400',
  info: 'text-blue-400',
  warn: 'text-yellow-400',
  error: 'text-red-400',
};

/** What svc writes in place of a text that is too long (partOf in its runEventForLiveView.ts). */
const TOO_LONG = /^\[\d+ KB, too long for the live view\]$/;
const kilobytes = (bytes: number) => Math.ceil(bytes / 1024);

// The scroll viewport is capped at max-h-48 (192px); each row is a single
// line of monospace text. Used both as the row-height estimate for the
// virtualizer and as its initialRect fallback (WEB-PERF-007).
const ROW_HEIGHT_PX = 20;
const PANEL_HEIGHT_PX = 192;

export function LogPanel({ logs = [], selectedVertexId }: LogPanelProps) {
  const { t } = useTranslation('canvas');
  const [expanded, setExpanded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const filtered = selectedVertexId
    ? logs.filter((l) => l.vertexId === selectedVertexId)
    : logs;

  // Only mount up to ~10 rows at a time (plus overscan) instead of every entry
  // in the up-to-2000-row ring buffer — avoids full-list reconciliation and
  // scrollIntoView layout thrash on every streamed log line while expanded.
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual manages its own memoization internally; every virtualizer-derived value (getTotalSize(), getVirtualItems(), measureElement) is consumed inline in this component's own JSX below and never passed to a memoized child component or hook, so the compiler's stale-UI risk does not apply here.
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT_PX,
    overscan: 10,
    initialRect: { width: 0, height: PANEL_HEIGHT_PX },
  });

  // web-26-F5: keying only on filtered.length misses content changes when the
  // capped ring buffer replaces the oldest entry with a new one (length stays
  // constant at MAX_LOG_ENTRIES) or when the user switches selectedVertexId to
  // a vertex with the same log count. Include the newest entry's seq so any
  // real content change triggers a scroll.
  const latestSeq = filtered.length > 0 ? filtered[filtered.length - 1]?.seq : undefined;
  useEffect(() => {
    if (expanded && filtered.length > 0) {
      virtualizer.scrollToIndex(filtered.length - 1, { align: 'end', behavior: 'smooth' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- virtualizer identity is stable per mount; including it would re-run this on every measurement
  }, [filtered.length, latestSeq, expanded]);

  if (filtered.length === 0 && !expanded) return null;

  return (
    <div className="absolute bottom-0 left-0 right-0 z-10 border-t border-border bg-background shadow-lg">
      <SecondaryButton
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm font-medium hover:bg-muted"
      >
        {expanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        {t('run.logs.title')} ({filtered.length})
      </SecondaryButton>
      {expanded && (
        <div ref={scrollRef} className="max-h-48 overflow-y-auto bg-background p-2 font-mono text-xs">
          {filtered.length === 0 && (
            <div className="text-muted-fg italic">{t('run.logs.empty')}</div>
          )}
          {filtered.length > 0 && (
            <div style={{ position: 'relative', width: '100%', height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const log = filtered[virtualRow.index]!;
                // key uses the monotonic seq counter stamped by appendLogCapped so
                // that entries with identical ts + vertexId (e.g. LLM runs emitting
                // many lines per millisecond) never collide.
                const key = `${log.ts}-${log.vertexId}-${log.seq}`;
                const displayText = log.kind === 'truncation'
                  ? t('run.logs.truncated', { count: log.dropped ?? 0 })
                  : log.shortenedFromBytes === undefined
                    ? log.message
                    : TOO_LONG.test(log.message)
                      ? t('run.logs.tooLong', { size: kilobytes(log.shortenedFromBytes) })
                      : `${log.message} ${t('run.logs.shortened', { size: kilobytes(log.shortenedFromBytes) })}`;
                return (
                  <div
                    key={key}
                    ref={virtualizer.measureElement}
                    data-index={virtualRow.index}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="flex gap-2"
                  >
                    <span className="shrink-0 text-muted-fg">
                      {new Date(log.ts).toISOString().slice(11, 23)}
                    </span>
                    <span className={`w-12 shrink-0 uppercase ${LEVEL_COLORS[log.level] ?? 'text-fg'}`}>
                      {log.level}
                    </span>
                    <span className="break-all text-fg">{displayText}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
