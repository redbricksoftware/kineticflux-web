import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Copy, Check, Square } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { useAuthStore } from '@/auth/authStore';
import { StatusBadge } from '@/components/runs/StatusBadge';
import { cancelRun, rerunRun } from '@/api/runs';
import { isTerminalRunStatus } from '@/api/runs/runStatus';
import { deriveRerunActions } from '@/api/runs/deriveRerunActions';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import { reportError } from '@/lib/reportError';
import { useAlertStore } from '@/stores/alertStore';
import { IconButton, CancelButton, DeleteButton } from '@/components/ui';
import { tellRerunRefused } from '@/components/runs/rerunRefused';
import { RerunMenu, type RerunRequestBody } from '@/components/runs/RerunMenu';
import type { RerunVersionInfo } from '@/components/runs/RerunVersionDialog';
import { DiagnoseWithAssistButton } from './DiagnoseWithAssistButton';

interface RunInspectHeaderProps {
  run: FlowRun;
  orgId: string;
  flowName: string;
  flowDeleted?: boolean;
  versionInfo?: RerunVersionInfo;
  onCancelRequested?: () => void;
}

export function RunInspectHeader({ run, orgId, flowName, flowDeleted = false, versionInfo, onCancelRequested }: RunInspectHeaderProps) {
  const { t } = useTranslation(['runs', 'common']);
  const navigate = useNavigate();
  const pushAlert = useAlertStore((s) => s.push);
  const [copied, setCopied] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [cancellingRunId, setCancellingRunId] = useState<string | null>(null);

  const shortId = `…${run.flowRunId.slice(-8)}`;
  const isInProgress = !isTerminalRunStatus(run.status);
  const isCancelling = cancellingRunId === run.flowRunId;
  // svc's rerunOptions.rerunnable already folds in terminal-status AND
  // flow-deleted checks (RerunOptionsDTO) — no separate client-side gate
  // needed for RUN STATE. null means "no rerun affordance at all"
  // (non-terminal run, PARTIAL run kind, or deleted flow).
  const rerunActions = deriveRerunActions(run.rerunOptions);
  // …but rerunnable says nothing about the CALLER'S permission, so a
  // FLOW_READ-only viewer saw a live Rerun split-button that 403s on click.
  // Rerun is an execute affordance: gate it exactly as LogsPage gates
  // RowRerunButton, and as WEB-SEC-009 gated StopButton.
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canExecute = hasPermission(orgId, PermissionENUM.FLOW_EXECUTE);

  function handleCopyId() {
    // web-29-F2: add a .catch so a denied/missing clipboard does not produce
    // an unhandled rejection. reportError surfaces the toast without rethrowing.
    // guard: navigator.clipboard is undefined in non-secure (HTTP) contexts;
    // accessing .writeText() there throws a synchronous TypeError that .catch() never sees.
    if (!navigator.clipboard) {
      reportError({ id: 'copy-run-id', boundary: 'run', error: new Error('Clipboard API unavailable') });
      return;
    }
    void navigator.clipboard.writeText(run.flowRunId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch((err: unknown) => {
      reportError({ id: 'copy-run-id', boundary: 'run', error: err });
    });
  }

  async function handleRerun(body: RerunRequestBody) {
    setRerunning(true);
    try {
      const { flowRunId } = await rerunRun(orgId, run.flowRunId, body);
      navigate(`/organizations/${orgId}/runs/${flowRunId}/inspect`);
    } catch (err) {
      tellRerunRefused('rerun-run', err, body, t, (again) => void handleRerun(again));
      setRerunning(false);
    }
  }

  async function handleStop() {
    const runId = run.flowRunId;
    setCancellingRunId(runId);
    try {
      await cancelRun(orgId, runId);
      onCancelRequested?.();
    } catch (err) {
      if (httpStatusOf(err) === 409) {
        onCancelRequested?.();
      } else {
        setCancellingRunId((prev) => (prev === runId ? null : prev));
        pushAlert({ variant: 'error', title: t('runs:cancel.errorGeneric'), description: messageFor(err, t) });
      }
    }
  }

  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-sidebar-bg px-4 py-2">
      <IconButton
        aria-label={t('common:actions.goBack')}
        onClick={() => navigate(-1)}
        className="shrink-0"
      >
        <ArrowLeft data-slot="icon" size={16} />
      </IconButton>

      <span className="min-w-0 max-w-full truncate text-sm font-semibold text-fg">{flowName}</span>

      {flowDeleted && (
        <span
          data-testid="flow-deleted-badge"
          className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-fg"
        >
          {t('runs:inspect.flowDeleted')}
        </span>
      )}

      <span className="shrink-0 text-muted-fg" aria-hidden="true">·</span>

      <CancelButton
        title={t('runs:inspect.copyFullId')}
        onClick={handleCopyId}
        className="shrink-0 whitespace-nowrap font-mono text-xs text-muted-fg"
      >
        <span>{t('runs:inspect.shortRunPrefix')} {shortId}</span>
        {copied ? (
          <Check size={11} className="text-emerald-500" />
        ) : (
          <Copy size={11} />
        )}
      </CancelButton>

      <StatusBadge status={run.status} />

      <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
        <DiagnoseWithAssistButton run={run} orgId={orgId} />

        {canExecute && isInProgress && (
          <DeleteButton
            type="button"
            data-testid="inspect-stop-button"
            disabled={isCancelling}
            onClick={() => void handleStop()}
            className="whitespace-nowrap"
          >
            <Square size={12} data-slot="icon" aria-hidden="true" />
            {isCancelling ? t('runs:cancel.confirming') : t('runs:inspect.stop')}
          </DeleteButton>
        )}

        {canExecute && rerunActions && (
          <RerunMenu actions={rerunActions} busy={rerunning} versionInfo={versionInfo} onRerun={(body) => void handleRerun(body)} />
        )}
      </div>
    </header>
  );
}
