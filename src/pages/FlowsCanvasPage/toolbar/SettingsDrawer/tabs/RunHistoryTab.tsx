import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { useFlowRuns } from '@/api/runs/useFlowRuns';

export interface RunHistoryTabProps {
  orgId: string;
  flowId: string;
  dirty: boolean;
  onSave: () => Promise<void>;
  onDiscard: () => void;
}

const STATUS_OPTIONS = [
  '',
  RunStatusENUM.SUCCEEDED,
  RunStatusENUM.FAILED,
  RunStatusENUM.CANCELLED,
  RunStatusENUM.TIMED_OUT,
  RunStatusENUM.RUNNING,
  RunStatusENUM.QUEUED,
] as const;

function statusBadgeClass(status: RunStatusENUM): string {
  switch (status) {
    case RunStatusENUM.SUCCEEDED:
      return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
    case RunStatusENUM.FAILED:
      return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
    case RunStatusENUM.CANCELLED:
      return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
    case RunStatusENUM.TIMED_OUT:
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300';
    case RunStatusENUM.RUNNING:
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
    case RunStatusENUM.QUEUED:
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300';
    default:
      return 'bg-muted text-muted-foreground';
  }
}

function statusDotClass(status: RunStatusENUM): string {
  switch (status) {
    case RunStatusENUM.SUCCEEDED:
      return 'bg-green-500';
    case RunStatusENUM.FAILED:
      return 'bg-red-500';
    case RunStatusENUM.CANCELLED:
      return 'bg-gray-400';
    case RunStatusENUM.TIMED_OUT:
      return 'bg-orange-500';
    case RunStatusENUM.RUNNING:
      return 'bg-blue-500 animate-pulse';
    case RunStatusENUM.QUEUED:
      return 'bg-yellow-500';
    default:
      return 'bg-muted-foreground';
  }
}

function formatDuration(startedAt: Date | null, finishedAt: Date | null): string {
  if (!startedAt) return '—';
  const end = finishedAt ? new Date(finishedAt) : new Date();
  const ms = end.getTime() - new Date(startedAt).getTime();
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

function formatRelative(date: Date | string): string {
  const d = new Date(date);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffS = Math.floor(diffMs / 1000);
  if (diffS < 60) return `${diffS}s ago`;
  const diffM = Math.floor(diffS / 60);
  if (diffM < 60) return `${diffM}m ago`;
  const diffH = Math.floor(diffM / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.floor(diffH / 24);
  return `${diffD}d ago`;
}

function triggerLabel(trigger: RunTriggerENUM): string {
  switch (trigger) {
    case RunTriggerENUM.MANUAL_UI: return 'Manual';
    case RunTriggerENUM.MANUAL_RERUN: return 'Re-run';
    case RunTriggerENUM.WEBHOOK: return 'Webhook';
    case RunTriggerENUM.SCHEDULE: return 'Schedule';
    case RunTriggerENUM.API: return 'API';
    case RunTriggerENUM.MCP: return 'MCP';
    case RunTriggerENUM.TEMPLATE_TEST: return 'Template Test';
    default: return trigger;
  }
}

export function RunHistoryTab({ orgId, flowId, dirty, onSave, onDiscard }: RunHistoryTabProps) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [pendingRunId, setPendingRunId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data: runs, isLoading, isError } = useFlowRuns({
    orgId,
    flowId,
    status: statusFilter || undefined,
  });

  function handleRunClick(flowRunId: string) {
    if (!dirty) {
      navigate(`/organizations/${orgId}/runs/${flowRunId}/inspect`);
      return;
    }
    setPendingRunId(flowRunId);
    setDialogOpen(true);
  }

  function handleCancel() {
    setDialogOpen(false);
    setPendingRunId(null);
  }

  function handleDiscard() {
    onDiscard();
    setDialogOpen(false);
    if (pendingRunId) {
      navigate(`/organizations/${orgId}/runs/${pendingRunId}/inspect`);
    }
    setPendingRunId(null);
  }

  async function handleSaveAndView() {
    if (!pendingRunId) return;
    setSaving(true);
    try {
      await onSave();
      setDialogOpen(false);
      navigate(`/organizations/${orgId}/runs/${pendingRunId}/inspect`);
    } finally {
      setSaving(false);
      setPendingRunId(null);
    }
  }

  const statusOptionLabel = (value: string) => {
    if (!value) return t('settings.tab.runHistory.statusAll');
    return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');
  };

  return (
    <div className="flex flex-col gap-3 pt-3">
      {/* Status filter */}
      <div className="flex items-center gap-2">
        <label
          htmlFor="run-status-filter"
          className="text-sm font-medium text-foreground shrink-0"
        >
          {t('settings.tab.runHistory.statusFilter')}
        </label>
        <select
          id="run-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label={t('settings.tab.runHistory.statusFilter')}
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {statusOptionLabel(s)}
            </option>
          ))}
        </select>
      </div>

      {/* Count line */}
      {!isLoading && !isError && runs && runs.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t('settings.tab.runHistory.showing', { count: runs.length })}
        </p>
      )}

      {/* Loading skeleton */}
      {isLoading && (
        <ul className="flex flex-col gap-2" aria-busy="true" aria-label={t('run.loading')}>
          {Array.from({ length: 5 }).map((_, i) => (
            <li
              key={i}
              className="h-14 rounded-md bg-muted animate-pulse"
              aria-hidden="true"
            />
          ))}
        </ul>
      )}

      {/* Error state */}
      {isError && (
        <p className="text-sm text-destructive">{t('run.failedOutput')}</p>
      )}

      {/* Empty state */}
      {!isLoading && !isError && runs && runs.length === 0 && (
        <p className="text-sm text-muted-foreground py-6 text-center">
          {t('settings.tab.runHistory.empty')}
        </p>
      )}

      {/* Run list */}
      {!isLoading && !isError && runs && runs.length > 0 && (
        <ul className="flex flex-col gap-1" role="list">
          {runs.map((run) => {
            const shortId = run.flowRunId.slice(0, 8) + '…';
            const enqueuedDate = new Date(run.enqueuedAt);
            return (
              <li key={run.flowRunId}>
                <button
                  type="button"
                  onClick={() => handleRunClick(run.flowRunId)}
                  className="w-full flex items-center gap-3 rounded-md border border-border bg-background px-3 py-2.5 text-left hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`${t('settings.tab.runHistory.statusFilter')}: ${run.status}, ${shortId}`}
                >
                  {/* Status dot */}
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${statusDotClass(run.status)}`}
                    aria-hidden="true"
                  />

                  {/* Main content */}
                  <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Run ID */}
                      <span className="text-xs font-mono text-muted-foreground truncate">
                        {shortId}
                      </span>
                      {/* Status badge */}
                      <span
                        className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${statusBadgeClass(run.status)}`}
                      >
                        {run.status.charAt(0) + run.status.slice(1).toLowerCase()}
                      </span>
                      {/* Trigger badge */}
                      <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        {triggerLabel(run.triggeredBy)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      {/* Duration */}
                      <span>{formatDuration(run.startedAt, run.finishedAt ?? null)}</span>
                      <span aria-hidden="true">·</span>
                      {/* Relative time */}
                      <time dateTime={enqueuedDate.toISOString()}>
                        {formatRelative(enqueuedDate)}
                      </time>
                    </div>
                  </div>

                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Unsaved changes dialog */}
      {dialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-dialog-title"
          aria-describedby="unsaved-dialog-desc"
          className="fixed inset-0 z-50 flex items-center justify-center"
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50"
            onClick={handleCancel}
            aria-hidden="true"
          />
          <div className="relative z-10 mx-4 max-w-sm w-full rounded-lg border border-border bg-background p-6 shadow-lg">
            <h2
              id="unsaved-dialog-title"
              className="text-base font-semibold text-foreground"
            >
              {t('settings.tab.runHistory.unsavedDialog.title')}
            </h2>
            <p
              id="unsaved-dialog-desc"
              className="mt-2 text-sm text-muted-foreground"
            >
              {t('settings.tab.runHistory.unsavedDialog.description')}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handleSaveAndView()}
                disabled={saving}
                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {t('settings.tab.runHistory.unsavedDialog.save')}
              </button>
              <button
                type="button"
                onClick={handleDiscard}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
              >
                {t('settings.tab.runHistory.unsavedDialog.discard')}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent"
              >
                {t('settings.tab.runHistory.unsavedDialog.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
