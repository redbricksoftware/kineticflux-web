import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useFlowRuns } from '@/api/runs/useFlowRuns';
import { Select, SecondaryButton, PrimaryButton, CancelButton, FormDialog } from '@/components/ui';
import { formatRelativeTime } from '@/lib/format/relativeTime';
import { formatDuration } from '@/lib/format/duration';
import { useAlertStore } from '@/stores/alertStore';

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

function formatRunDuration(startedAt: Date | null, finishedAt: Date | null): string {
  if (!startedAt) return '—';
  const end = finishedAt ? new Date(finishedAt) : new Date();
  const ms = end.getTime() - new Date(startedAt).getTime();
  return formatDuration(ms);
}

export function RunHistoryTab({ orgId, flowId, dirty, onSave, onDiscard }: RunHistoryTabProps) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const pushAlert = useAlertStore((s) => s.push);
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
      setPendingRunId(null);
    } catch {
      // Keep the dialog open so the user can retry or discard.
      pushAlert({ variant: 'error', title: t('settings.tab.runHistory.saveError') });
    } finally {
      setSaving(false);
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
        <Select
          id="run-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label={t('settings.tab.runHistory.statusFilter')}
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {statusOptionLabel(s)}
            </option>
          ))}
        </Select>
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
                <SecondaryButton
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
                        {t(`settings.tab.runHistory.trigger.${run.triggeredBy}`, { defaultValue: run.triggeredBy })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      {/* Duration — PATTERN-RELTIME: shared formatDuration helper */}
                      <span>{formatRunDuration(run.startedAt, run.finishedAt ?? null)}</span>
                      <span aria-hidden="true">·</span>
                      {/* Relative time — PATTERN-RELTIME: shared formatRelativeTime helper */}
                      <time dateTime={enqueuedDate.toISOString()}>
                        {formatRelativeTime(enqueuedDate.getTime(), t)}
                      </time>
                    </div>
                  </div>

                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                </SecondaryButton>
              </li>
            );
          })}
        </ul>
      )}

      {/* Unsaved changes dialog — W9: shared FormDialog (focus-trap + Escape + restore) */}
      <FormDialog
        open={dialogOpen}
        onClose={handleCancel}
        title={t('settings.tab.runHistory.unsavedDialog.title')}
        description={t('settings.tab.runHistory.unsavedDialog.description')}
        size="sm"
        footer={
          <div className="flex flex-col gap-2 w-full">
            <PrimaryButton
              type="button"
              onClick={() => void handleSaveAndView()}
              disabled={saving}
            >
              {t('settings.tab.runHistory.unsavedDialog.save')}
            </PrimaryButton>
            <SecondaryButton
              type="button"
              onClick={handleDiscard}
            >
              {t('settings.tab.runHistory.unsavedDialog.discard')}
            </SecondaryButton>
            <CancelButton
              type="button"
              onClick={handleCancel}
            >
              {t('settings.tab.runHistory.unsavedDialog.cancel')}
            </CancelButton>
          </div>
        }
      >
        <span />
      </FormDialog>
    </div>
  );
}
