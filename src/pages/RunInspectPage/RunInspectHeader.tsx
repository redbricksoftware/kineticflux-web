import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Copy, Check, Play } from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { StatusBadge } from '@/components/runs/StatusBadge';
import { cn } from '@/lib/utils';

interface RunInspectHeaderProps {
  run: FlowRun;
  flowName: string;
}

export function RunInspectHeader({ run, flowName }: RunInspectHeaderProps) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const shortId = `${run.flowRunId.slice(0, 8)}…`;

  function handleCopyId() {
    void navigator.clipboard.writeText(run.flowRunId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-sidebar-bg px-4">
      {/* Back */}
      <button
        type="button"
        aria-label="Go back"
        onClick={() => navigate(-1)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-fg transition-colors hover:bg-muted hover:text-fg"
      >
        <ArrowLeft size={16} />
      </button>

      {/* Flow name */}
      <span className="truncate text-sm font-semibold text-fg">{flowName}</span>

      <span className="text-muted-fg">·</span>

      {/* Run ID */}
      <button
        type="button"
        title="Click to copy full run ID"
        onClick={handleCopyId}
        className={cn(
          'flex items-center gap-1 font-mono text-xs text-muted-fg transition-colors hover:text-fg',
        )}
      >
        <span>Run {shortId}</span>
        {copied ? (
          <Check size={11} className="text-emerald-500" />
        ) : (
          <Copy size={11} />
        )}
      </button>

      {/* Status badge */}
      <StatusBadge status={run.status} />

      {/* Spacer */}
      <div className="ml-auto" />

      {/* Re-run button — disabled until Phase 3 */}
      <button
        type="button"
        disabled
        title="Re-run available in Phase 3"
        className="flex cursor-not-allowed items-center gap-1.5 rounded-md border border-border bg-card-bg px-3 py-1.5 text-xs font-medium text-muted-fg opacity-50"
      >
        <Play size={11} />
        Re-run
      </button>
    </header>
  );
}
