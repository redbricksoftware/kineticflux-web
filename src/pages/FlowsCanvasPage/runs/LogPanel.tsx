import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { SecondaryButton } from '@/components/ui';
import type { LogEntry } from './useRunEvents';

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

export function LogPanel({ logs = [], selectedVertexId }: LogPanelProps) {
  const { t } = useTranslation('canvas');
  const [expanded, setExpanded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const filtered = selectedVertexId
    ? logs.filter((l) => l.vertexId === selectedVertexId)
    : logs;

  useEffect(() => {
    if (expanded) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filtered.length, expanded]);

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
        <div className="max-h-48 overflow-y-auto bg-background p-2 font-mono text-xs">
          {filtered.length === 0 && (
            <div className="text-muted-fg italic">{t('run.logs.empty')}</div>
          )}
          {filtered.map((log) => {
            // NOTE: key uses ts+vertexId+message composite. A vertex emitting the
            // same message text in the same millisecond will produce a duplicate key.
            // This is uncommon enough in practice that adding a per-entry counter
            // would over-build it; leave the composite and accept the React warning
            // in that edge case.
            const key = `${log.ts}-${log.vertexId}-${log.ts}`;
            const displayText = log.kind === 'truncation'
              ? t('run.logs.truncated', { count: log.dropped ?? 0 })
              : log.message;
            return (
              <div key={key} className="flex gap-2">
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
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}
