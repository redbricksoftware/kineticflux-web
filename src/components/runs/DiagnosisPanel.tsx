import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import ReactMarkdown from 'react-markdown';
import { ImageAsLink } from '@/components/common/ImageAsLink';
import { ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { useRunDiagnosis } from '@/api/runs/useRunDiagnosis';
import { useAssistantStore } from '@/stores/assistantStore';
import { AppLink, SecondaryButton } from '@/components/ui';

export interface DiagnosisPanelProps {
  orgId: string;
  flowRunId: string;
}

function formatDate(d: Date | string | null | undefined, locale?: string): string {
  if (!d) return '—';
  return new Date(d).toLocaleString(locale || undefined, { dateStyle: 'short', timeStyle: 'short' });
}

const STATUS_ONE_LINER_KEY: Record<
  Exclude<FlowDiagnosisStatusENUM, FlowDiagnosisStatusENUM.COMPLETED>,
  string
> = {
  [FlowDiagnosisStatusENUM.PENDING]: 'diagnosis.status.pending',
  [FlowDiagnosisStatusENUM.RUNNING]: 'diagnosis.status.running',
  [FlowDiagnosisStatusENUM.FAILED]: 'diagnosis.status.failed',
};

const PENDING_DIAGNOSIS_STATUSES: ReadonlySet<FlowDiagnosisStatusENUM> = new Set([
  FlowDiagnosisStatusENUM.PENDING,
  FlowDiagnosisStatusENUM.RUNNING,
]);

// Same poll cadence as useRunSnapshot.ts's POLL_MS for a live (non-terminal) run.
const DIAGNOSIS_POLL_MS = 3000;

/**
 * Collapsible "AI Diagnosis" section for the run-inspect page (AUTODIAG
 * Task 7). Fetches via `useRunDiagnosis`, which maps svc's 404 (no diagnosis
 * exists for this run OR its flow) to `null` data — this component renders
 * nothing in that case, and nothing while the query is still loading, so it
 * never flashes an empty section before data arrives.
 *
 * Container idiom (border-b + bg-card-bg + px-4, text-[11px] muted-fg meta
 * row) matches `RunInspectMeta`; the collapse affordance (chevron toggle
 * button) matches the `Section` pattern in `RunSnapshotInspectorPanel`.
 *
 * Polls every 3s (same cadence as `useRunSnapshot`'s live-run polling) while
 * the diagnosis itself is still PENDING/RUNNING, so an in-flight diagnosis
 * reaches COMPLETED without a manual reload (AUTODIAG Task 7 review, Finding
 * 2). Stops polling once the diagnosis is terminal (COMPLETED/FAILED) or
 * absent (null — no diagnosis row at all, distinct from "still generating").
 *
 * "Open in Assist" hands off to Assist via `open('panel')` +
 * `setPendingComposerDraft(diagnosis.flowId, text)` (NOT `setComposerDraft`
 * directly, and `composerAutoSend` is never touched) and navigates to the
 * flow's canvas (`/flows/:flowId`), since `<AssistantPanel>` only mounts
 * inside `FlowsCanvasPage`. `pendingComposerDraft` (assistantStore.ts) is
 * target-scoped and drained CONVERGENTLY by a re-applying effect in
 * `AssistantPanel/composer.tsx` — see that field's doc comment for the full
 * mechanism and why two earlier, simpler designs both proved racy.
 */
export function DiagnosisPanel({ orgId, flowRunId }: DiagnosisPanelProps) {
  const { t, i18n } = useTranslation('runs');
  const navigate = useNavigate();
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setPendingComposerDraft = useAssistantStore((s) => s.setPendingComposerDraft);
  const [open, setOpen] = useState(true);

  const { data, isLoading } = useRunDiagnosis(orgId, flowRunId, {
    refetchInterval: (query) => {
      const d = query.state.data;
      if (!d) return false;
      return PENDING_DIAGNOSIS_STATUSES.has(d.diagnosis.status) ? DIAGNOSIS_POLL_MS : false;
    },
  });

  if (isLoading || !data) return null;

  const { relation, diagnosis, isSameError } = data;
  const isOfOtherError = relation === 'LATEST_FOR_FLOW' && !isSameError;
  const isCompleted = diagnosis.status === FlowDiagnosisStatusENUM.COMPLETED;
  const bodyText = (diagnosis.markdown ?? diagnosis.summary ?? '').trim();

  function handleOpenInAssist() {
    const template = isOfOtherError
      ? t('diagnosis.assistPrefill.otherError', { markdown: bodyText, runId: flowRunId })
      : t('diagnosis.assistPrefill.template', { markdown: bodyText });
    openAssistPanel('panel');
    setPendingComposerDraft(diagnosis.flowId, template);
    navigate(`/flows/${diagnosis.flowId}`);
  }

  return (
    <section aria-label={t('diagnosis.title')} className="shrink-0 border-b border-border bg-card-bg">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={t('diagnosis.toggleAriaLabel')}
        className="flex w-full items-center gap-1.5 px-4 py-1.5 text-left text-xs font-semibold text-fg hover:bg-muted/40"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <Sparkles size={12} className="text-muted-fg" />
        {t('diagnosis.title')}
      </button>
      {open && (
        <div className="px-4 pb-3 text-[11px] text-muted-fg">
          {isCompleted ? (
            <>
              <div className="flex items-center gap-3 pb-2">
                <span>
                  <span className="font-medium text-fg">{t('diagnosis.meta.model')}</span>{' '}
                  {diagnosis.model ?? '—'}
                </span>
                <span className="text-border" aria-hidden="true">·</span>
                <span>
                  <span className="font-medium text-fg">{t('diagnosis.meta.generatedAt')}</span>{' '}
                  {formatDate(diagnosis.standardFields?.createdDate, i18n.language)}
                </span>
              </div>
              {relation === 'LATEST_FOR_FLOW' && (
                <p className="mb-2 text-amber-600 dark:text-amber-400">
                  {t(isOfOtherError ? 'diagnosis.latestForFlow.otherError' : 'diagnosis.latestForFlow.note')}{' '}
                  <AppLink href={`/organizations/${orgId}/runs/${diagnosis.flowRunId}/inspect`}>
                    {t('diagnosis.latestForFlow.viewOriginal')}
                  </AppLink>
                </p>
              )}
              {bodyText && (
                <div className="max-w-none text-xs text-fg [&_a]:underline [&_code]:font-mono [&_h1]:text-sm [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_p]:mb-2 [&_strong]:font-semibold">
                  <ReactMarkdown components={{ img: ImageAsLink }}>{bodyText}</ReactMarkdown>
                </div>
              )}
              {bodyText && (
                <SecondaryButton type="button" onClick={handleOpenInAssist} className="mt-2">
                  <Sparkles size={12} />
                  {t('diagnosis.openInAssist')}
                </SecondaryButton>
              )}
            </>
          ) : (
            <p>
              {t(
                STATUS_ONE_LINER_KEY[
                  diagnosis.status as Exclude<FlowDiagnosisStatusENUM, FlowDiagnosisStatusENUM.COMPLETED>
                ],
              )}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
