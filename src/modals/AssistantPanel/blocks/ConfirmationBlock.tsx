import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AssistConfirmationSubmission } from '@kineticflux/shared-dto/assist/assist-message-block.dto';
import { ConfirmationDetail } from './ConfirmationDetail';
import { useAssistStream } from '../hooks/useAssistStream';
import { PrimaryButton, CancelButton } from '@/components/ui';

interface Props {
  callId: string;
  toolName: string;
  summary: { title: string; detail: string };
  orgId: string;
  flowId: string;
  /** The answer is in the conversation already. */
  answered?: boolean;
}

/**
 * Renders an inline confirmation card when the assistant needs explicit
 * user approval before executing a consequential action (e.g., triggering
 * a production run, re-running, or cancelling a run).
 *
 * On Confirm → submitForm(callId, { __confirmation: true, confirmed: true })
 * On Cancel  → submitForm(callId, { __confirmation: true, confirmed: false })
 *
 * The composer is locked (pendingFormCallId is set in useAssistStream) until
 * one of the buttons is clicked, matching the form-prompt locking behavior.
 */
export function ConfirmationBlock({ callId, toolName: _toolName, summary, orgId, flowId, answered }: Props) {
  const { t } = useTranslation('assist');
  const { submitForm } = useAssistStream(orgId, flowId);
  const [submitted, setSubmitted] = useState(false);

  const handleAction = (confirmed: boolean) => {
    if (submitted) return;
    setSubmitted(true);
    const payload: AssistConfirmationSubmission = { __confirmation: true, confirmed };
    // submitForm REJECTS on a fatal stream failure (the error is also rendered
    // as an error block in the thread). Re-enable the buttons so the user can
    // retry, and handle the rejection so it is never an unhandled promise.
    void submitForm(callId, payload).catch(() => setSubmitted(false));
  };

  return (
    <div
      role="group"
      aria-label={t('panel.confirmation.ariaLabel')}
      className="my-2 max-w-sm rounded-lg border border-border bg-card-bg p-3 shadow-sm"
    >
      <div className="mb-1 text-sm font-semibold text-fg">{summary.title}</div>
      <ConfirmationDetail detail={summary.detail} />
      {answered ? (
        <div className="text-xs text-muted-fg">{t('panel.answered')}</div>
      ) : (
        <div className="flex gap-2">
          <PrimaryButton
            type="button"
            disabled={submitted}
            onClick={() => handleAction(true)}
          >
            {t('panel.confirmation.confirm')}
          </PrimaryButton>
          <CancelButton
            type="button"
            disabled={submitted}
            onClick={() => handleAction(false)}
          >
            {t('panel.confirmation.cancel')}
          </CancelButton>
        </div>
      )}
    </div>
  );
}
