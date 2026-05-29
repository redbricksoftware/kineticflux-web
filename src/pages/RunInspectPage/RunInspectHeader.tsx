import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Copy, Check, Play, Loader2 } from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { StatusBadge } from '@/components/runs/StatusBadge';
import { isTerminalRunStatus } from './useRunSnapshot';
import { rerunRun } from '@/api/runs';
import { reportError } from '@/lib/reportError';
import { cn } from '@/lib/utils';

interface RunInspectHeaderProps {
  run: FlowRun;
  orgId: string;
  flowName: string;
  flowDeleted?: boolean;
}

export function RunInspectHeader({ run, orgId, flowName, flowDeleted = false }: RunInspectHeaderProps) {
  const { t } = useTranslation(['runs', 'common']);
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [rerunning, setRerunning] = useState(false);

  const shortId = `${run.flowRunId.slice(0, 8)}…`;
  const canRerun = isTerminalRunStatus(run.status) && !rerunning;

  function handleCopyId() {
    void navigator.clipboard.writeText(run.flowRunId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleRerun() {
    setRerunning(true);
    try {
      const { flowRunId } = await rerunRun(orgId, run.flowRunId);
      navigate(`/organizations/${orgId}/runs/${flowRunId}/inspect`);
    } catch (err) {
      reportError({ id: 'rerun-run', boundary: 'run', error: err });
      setRerunning(false);
    }
  }

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-sidebar-bg px-4">
      <button
        type="button"
        aria-label={t('common:actions.goBack')}
        onClick={() => navigate(-1)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-fg transition-colors hover:bg-muted hover:text-fg"
      >
        <ArrowLeft size={16} />
      </button>

      <span className="truncate text-sm font-semibold text-fg">{flowName}</span>

      {flowDeleted && (
        <span
          data-testid="flow-deleted-badge"
          className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-fg"
        >
          {t('runs:inspect.flowDeleted')}
        </span>
      )}

      <span className="text-muted-fg" aria-hidden="true">·</span>

      <button
        type="button"
        title={t('runs:inspect.copyFullId')}
        onClick={handleCopyId}
        className={cn(
          'flex items-center gap-1 font-mono text-xs text-muted-fg transition-colors hover:text-fg',
        )}
      >
        <span>{t('runs:inspect.shortRunPrefix')} {shortId}</span>
        {copied ? (
          <Check size={11} className="text-emerald-500" />
        ) : (
          <Copy size={11} />
        )}
      </button>

      <StatusBadge status={run.status} />

      <div className="ml-auto" />

      <button
        type="button"
        disabled={!canRerun}
        title={canRerun ? t('runs:inspect.rerunHint') : undefined}
        onClick={() => void handleRerun()}
        className={cn(
          'flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium transition-colors',
          canRerun
            ? 'bg-card-bg text-fg hover:bg-muted cursor-pointer'
            : 'bg-card-bg text-muted-fg opacity-50 cursor-not-allowed',
        )}
      >
        {rerunning ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
        {t('runs:inspect.rerun')}
      </button>
    </header>
  );
}
