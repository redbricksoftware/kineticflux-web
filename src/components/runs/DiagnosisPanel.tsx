import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import ReactMarkdown from 'react-markdown';
import { ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { useRunDiagnosis } from '@/api/runs/useRunDiagnosis';
import { useAssistantStore } from '@/stores/assistantStore';
import { AppLink, SecondaryButton } from '@/components/ui';

export interface DiagnosisPanelProps {
  orgId: string;
  flowRunId: string;
}

function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}

const STATUS_ONE_LINER_KEY: Record<
  Exclude<FlowDiagnosisStatusENUM, FlowDiagnosisStatusENUM.COMPLETED>,
  string
> = {
  [FlowDiagnosisStatusENUM.PENDING]: 'diagnosis.status.pending',
  [FlowDiagnosisStatusENUM.RUNNING]: 'diagnosis.status.running',
  [FlowDiagnosisStatusENUM.FAILED]: 'diagnosis.status.failed',
};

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
 * NOTE (known limitation, flagged at implementation time): "Open in Assist"
 * calls the exact hook contract given in the AUTODIAG Task 7 brief —
 * `open('panel')` then `setComposerDraft(text)`, never touching
 * `composerAutoSend` — and additionally navigates to the flow's canvas
 * (`/flows/:flowId`) since `<AssistantPanel>` is only mounted inside
 * `FlowsCanvasPage` (web/src/pages/FlowsCanvasPage/FlowsCanvasPage.tsx:1041)
 * and would otherwise never become visible from this page. However,
 * `FlowsCanvasPage`'s `setActiveFlow` effect resets `composerDraft` to `''`
 * whenever `flowId` changes (assistantStore.ts's `setActiveFlow`), which it
 * will here since this page never sets the assistant store's active flow —
 * so the prefilled text is likely to be cleared before the user sees it.
 * This is the same tension the org-Assist seed handoff already worked around
 * by using the separate, always-auto-send `pendingSeedPrompt` field instead
 * of `composerDraft` (see FlowsCanvasPage.tsx:219-222) — not usable here
 * since this feature must NOT auto-send. Fixing this for real needs a new
 * non-auto-send analog of `pendingSeedPrompt` in assistantStore.ts, drained
 * by FlowsCanvasPage's Composer without sending; both files are outside this
 * task's/agent's ownership (shared store + canvas). Flagged for a follow-up.
 */
export function DiagnosisPanel({ orgId, flowRunId }: DiagnosisPanelProps) {
  const { t } = useTranslation('runs');
  const navigate = useNavigate();
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setComposerDraft = useAssistantStore((s) => s.setComposerDraft);
  const [open, setOpen] = useState(true);

  const { data, isLoading } = useRunDiagnosis(orgId, flowRunId);

  if (isLoading || !data) return null;

  const { relation, diagnosis } = data;
  const isCompleted = diagnosis.status === FlowDiagnosisStatusENUM.COMPLETED;
  const bodyText = (diagnosis.markdown ?? diagnosis.summary ?? '').trim();

  function handleOpenInAssist() {
    const template = t('diagnosis.assistPrefill.template', { markdown: bodyText });
    openAssistPanel('panel');
    setComposerDraft(template);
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
                  {formatDate(diagnosis.standardFields?.createdDate)}
                </span>
              </div>
              {relation === 'LATEST_FOR_FLOW' && (
                <p className="mb-2 text-amber-600 dark:text-amber-400">
                  {t('diagnosis.latestForFlow.note')}{' '}
                  <AppLink href={`/organizations/${orgId}/runs/${diagnosis.flowRunId}/inspect`}>
                    {t('diagnosis.latestForFlow.viewOriginal')}
                  </AppLink>
                </p>
              )}
              {bodyText && (
                <div className="max-w-none text-xs text-fg [&_a]:underline [&_code]:font-mono [&_h1]:text-sm [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_p]:mb-2 [&_strong]:font-semibold">
                  <ReactMarkdown>{bodyText}</ReactMarkdown>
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
