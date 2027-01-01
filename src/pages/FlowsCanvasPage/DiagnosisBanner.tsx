import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import { ImageAsLink } from '@/components/common/ImageAsLink';
import { Sparkles, X } from 'lucide-react';
import type { FlowDiagnosis } from '@kineticflux/shared-dto/flow-diagnosis/flowDiagnosis.entity';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { useFlowRuns } from '@/api/runs/useFlowRuns';
import { useFlowDiagnoses } from '@/api/flows/useFlowDiagnoses';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { useAssistantStore } from '@/stores/assistantStore';
import { useRegisterOpenDialog } from '@/lib/openDialogs';
import { IconButton, SecondaryButton } from '@/components/ui';

export interface DiagnosisBannerProps {
  orgId: string;
  flowId: string;
}

// "Failed" here is the same terminal-failure superset RunErrorPill uses
// (FAILED and TIMED_OUT both read as "this run needs attention").
const FAILURE_STATUSES: ReadonlySet<RunStatusENUM> = new Set([
  RunStatusENUM.FAILED,
  RunStatusENUM.TIMED_OUT,
]);

const MAX_DIAGNOSIS_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const dismissedKey = (flowId: string) => `kf_diag_dismissed_${flowId}`;

function isWithinAge(date: Date | string | undefined, maxAgeMs: number): boolean {
  if (!date) return false;
  const ts = new Date(date).getTime();
  return Number.isFinite(ts) && Date.now() - ts <= maxAgeMs;
}

/**
 * Canvas top-center "recommend a fix" banner (AUTODIAG Task 8). Mounted as a
 * sibling of RunErrorPill in FlowsCanvasPage's overlay stack.
 *
 * Renders when the flow's latest run is FAILED/TIMED_OUT AND its most recent
 * diagnosis (any status, `useFlowDiagnoses` limit:1) is itself COMPLETED and
 * ≤7 days old — a newer PENDING/RUNNING/FAILED diagnosis suppresses the
 * banner rather than falling back to an older COMPLETED one, mirroring how
 * the rest of the system (cooldown skip logic, DiagnosisPanel) always reasons
 * about "the flow's most recent diagnosis" as a single unit.
 *
 * Dismiss is a UI-preference localStorage entry (`kf_diag_dismissed_<flowId>`
 * = the dismissed diagnosisId, per CLAUDE.md's non-sensitive-preference
 * convention) — a newer diagnosisId no longer matches the stored value, so
 * the banner reappears automatically.
 *
 * "Open in Assist" uses the same convergent `setPendingComposerDraft` +
 * `open('panel')` handoff as DiagnosisPanel.tsx and DiagnoseWithAssistButton
 * (never `setComposerDraft` directly, `composerAutoSend` is never touched).
 * Unlike those two callers, this component is already mounted INSIDE
 * FlowsCanvasPage for this exact flowId, so there is no cross-page navigate
 * to perform.
 */
export function DiagnosisBanner({ orgId, flowId }: DiagnosisBannerProps) {
  const { t } = useTranslation('canvas');
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setPendingComposerDraft = useAssistantStore((s) => s.setPendingComposerDraft);

  // The list of runs knows of no run that starts here, nor of its end, unless it is asked again.
  const { runStatus } = useRunNodeStatusContext();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (runStatus !== 'idle') void queryClient.invalidateQueries({ queryKey: ['runs', orgId, 'flow', flowId] });
  }, [runStatus, queryClient, orgId, flowId]);

  const { data: runs } = useFlowRuns({ orgId, flowId, limit: 1 });
  const latestRunFailed = Boolean(runs?.[0] && FAILURE_STATUSES.has(runs[0].status));

  const { data: diagnoses } = useFlowDiagnoses(orgId, flowId, {
    limit: 1,
    enabled: latestRunFailed,
    awaitedFor: latestRunFailed ? runs?.[0] : undefined,
  });
  const latest: FlowDiagnosis | null = diagnoses?.[0] ?? null;

  const [slideOverOpen, setSlideOverOpen] = useState(false);
  useRegisterOpenDialog(slideOverOpen);

  // FlowsCanvasInner never remounts across a client-side flow-to-flow
  // navigation (no `key={flowId}`), so the dismissed-id must be re-read
  // whenever flowId itself changes. This is the React-endorsed "adjusting
  // state during render" idiom (see react.dev "You Might Not Need an
  // Effect") rather than a useEffect — a synchronous setState inside an
  // effect body is an extra, avoidable render and trips
  // react-hooks/set-state-in-effect. The sentinel (`prevFlowId`) must start
  // seeded from the SAME value as `dismissedId`'s lazy initializer (both
  // keyed off the initial `flowId`) so the very first render never sees
  // `flowId !== prevFlowId` and double-applies the read.
  const [prevFlowId, setPrevFlowId] = useState(flowId);
  const [dismissedId, setDismissedId] = useState<string | null>(() =>
    window.localStorage.getItem(dismissedKey(flowId)),
  );
  if (flowId !== prevFlowId) {
    setPrevFlowId(flowId);
    setDismissedId(window.localStorage.getItem(dismissedKey(flowId)));
  }

  const eligible =
    latestRunFailed &&
    latest != null &&
    latest.status === FlowDiagnosisStatusENUM.COMPLETED &&
    isWithinAge(latest.standardFields?.createdDate, MAX_DIAGNOSIS_AGE_MS);

  if (!eligible || !latest || dismissedId === latest.diagnosisId) return null;

  function handleDismiss() {
    window.localStorage.setItem(dismissedKey(flowId), latest!.diagnosisId);
    setDismissedId(latest!.diagnosisId);
  }

  function handleOpenInAssist() {
    const bodyText = (latest!.markdown ?? latest!.summary ?? '').trim();
    const template = t('diagnosisBanner.assistPrefill.template', { markdown: bodyText });
    openAssistPanel('panel');
    setPendingComposerDraft(flowId, template);
    setSlideOverOpen(false);
  }

  return (
    <>
      <div
        role="status"
        data-testid="diagnosis-banner"
        aria-label={t('diagnosisBanner.ariaLabel')}
        className="flex max-w-md items-center gap-2 rounded-full border border-border bg-card-bg px-3 py-1 text-xs shadow"
      >
        <Sparkles size={12} className="shrink-0 text-purple-500 dark:text-purple-400" aria-hidden="true" />
        <span className="truncate">{latest.summary ?? t('diagnosisBanner.summaryFallback')}</span>
        <SecondaryButton
          type="button"
          onClick={() => setSlideOverOpen(true)}
          className="shrink-0 px-2 py-0.5 text-xs"
        >
          {t('diagnosisBanner.view')}
        </SecondaryButton>
        <IconButton
          type="button"
          aria-label={t('diagnosisBanner.dismiss')}
          title={t('diagnosisBanner.dismiss')}
          onClick={handleDismiss}
          className="shrink-0"
        >
          <X size={12} />
        </IconButton>
      </div>
      {slideOverOpen &&
        createPortal(
          <DiagnosisSlideOver
            diagnosis={latest}
            onClose={() => setSlideOverOpen(false)}
            onOpenInAssist={handleOpenInAssist}
          />,
          document.body,
        )}
    </>
  );
}

function DiagnosisSlideOver({
  diagnosis,
  onClose,
  onOpenInAssist,
}: {
  diagnosis: FlowDiagnosis;
  onClose: () => void;
  onOpenInAssist: () => void;
}) {
  const { t } = useTranslation('canvas');
  const bodyText = (diagnosis.markdown ?? diagnosis.summary ?? '').trim();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <>
      <div
        data-testid="diagnosis-banner-backdrop"
        role="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/20"
      />
      <aside
        data-testid="diagnosis-banner-slideover"
        role="dialog"
        aria-label={t('diagnosisBanner.slideOver.title')}
        className="fixed inset-y-0 right-0 z-50 flex w-[max(360px,50%)] flex-col border-l border-border bg-card-bg shadow-lg"
      >
        <header className="flex items-center justify-between border-b border-border px-3 py-2">
          <h2 className="text-sm font-semibold">{t('diagnosisBanner.slideOver.title')}</h2>
          <IconButton
            type="button"
            onClick={onClose}
            aria-label={t('diagnosisBanner.slideOver.close')}
            className="rounded p-1 text-muted-fg hover:bg-muted"
          >
            <X size={14} />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto p-3 text-xs text-fg [&_a]:underline [&_code]:font-mono [&_h1]:text-sm [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_p]:mb-2 [&_strong]:font-semibold">
          {bodyText && <ReactMarkdown components={{ img: ImageAsLink }}>{bodyText}</ReactMarkdown>}
        </div>
        <footer className="border-t border-border bg-muted/40 px-3 py-2">
          <SecondaryButton type="button" onClick={onOpenInAssist}>
            <Sparkles size={12} />
            {t('diagnosisBanner.openInAssist')}
          </SecondaryButton>
        </footer>
      </aside>
    </>
  );
}
