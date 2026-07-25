import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Send, Square } from 'lucide-react';
import { useAssistantStore } from '../../stores/assistantStore';
import { useAssistStream } from './hooks/useAssistStream';
import { PrimaryButton, DeleteButton, Textarea } from '@/components/ui';
import { useAutosizeTextarea } from '@/hooks/useAutosizeTextarea';
import { ASSIST_MESSAGE_MAX_TEXT_LENGTH } from '@/lib/assistMessageLimits';

interface Props {
  orgId: string;
  flowId: string;
  // Parent owns the useAssistConversation handle (see index.tsx + bug #23) and
  // threads refetch down so Stop can pull any server-persisted blocks
  // (e.g. form-prompt) into the store without a hard browser refresh.
  onRefetchConversation?: () => unknown;
}

export function Composer({ orgId, flowId, onRefetchConversation }: Props) {
  const { t } = useTranslation('assist');
  const draft = useAssistantStore((s) => s.composerDraft);
  const setComposerDraft = useAssistantStore((s) => s.setComposerDraft);
  const composerAutoSend = useAssistantStore((s) => s.composerAutoSend);
  const setComposerAutoSend = useAssistantStore((s) => s.setComposerAutoSend);
  const pendingSeedPrompt = useAssistantStore((s) => s.pendingSeedPrompt);
  const setPendingSeedPrompt = useAssistantStore((s) => s.setPendingSeedPrompt);
  const pendingComposerDraft = useAssistantStore((s) => s.pendingComposerDraft);
  const setPendingComposerDraft = useAssistantStore((s) => s.setPendingComposerDraft);
  const streaming = useAssistantStore((s) => s.streaming);
  const { sendUserText, abort } = useAssistStream(orgId, flowId);
  const disabled = streaming !== null;
  const streamingNoForm = streaming !== null && !streaming.pendingFormCallId;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useAutosizeTextarea(inputRef, draft);
  // svc rejects text longer than ASSIST_MESSAGE_MAX_TEXT_LENGTH with a 400 that
  // the SSE layer surfaces as an opaque stream_fatal. Block it here (send button
  // disabled + a clear message) so the user knows the ceiling before sending.
  const overLimit = draft.length > ASSIST_MESSAGE_MAX_TEXT_LENGTH;

  // Focus the input whenever a non-empty draft is written from outside
  // (e.g. the PipelinePane "Ask Assist to fix" button). We watch the
  // draft length transition from 0 → >0 to avoid stealing focus on every
  // keystroke the user types.
  const prevLenRef = useRef(draft.length);
  useEffect(() => {
    const prev = prevLenRef.current;
    prevLenRef.current = draft.length;
    if (prev === 0 && draft.length > 0) {
      inputRef.current?.focus();
    }
  }, [draft.length]);

  // Drain the auto-send flag: when composerAutoSend flips true and there is
  // a non-empty draft, send immediately then clear both flag and draft.
  // web-16-F1: guard on `disabled` (streaming !== null) — same gate the manual
  // submit path uses — so "Fix autonomously" can't interrupt an in-flight turn.
  useEffect(() => {
    if (!composerAutoSend) return;
    if (disabled) return; // don't interrupt an active stream
    const text = useAssistantStore.getState().composerDraft.trim();
    setComposerAutoSend(false);
    setComposerDraft('');
    if (text) void sendUserText(text);
  }, [composerAutoSend, disabled, sendUserText, setComposerAutoSend, setComposerDraft]);

  // Drain the org-Assist build seed: when start_flow_build hands a flow off to
  // this canvas, FlowsCanvasPage sets `pendingSeedPrompt`. Send it once, then
  // clear. Reading the live store value (not the closure) + clearing before the
  // send makes this single-fire under StrictMode's double-invoke — same shape as
  // the auto-send drain above.
  useEffect(() => {
    if (!pendingSeedPrompt) return;
    if (disabled) return; // wait until any active stream finishes
    const text = useAssistantStore.getState().pendingSeedPrompt?.trim() ?? '';
    setPendingSeedPrompt(null);
    if (text) void sendUserText(text);
  }, [pendingSeedPrompt, disabled, sendUserText, setPendingSeedPrompt]);

  // Drain the cross-page composer-draft handoff (AUTODIAG Task 7 review fix):
  // DiagnosisPanel / DiagnoseWithAssistButton, mounted OUTSIDE the canvas, set
  // `pendingComposerDraft` instead of `composerDraft` directly, because
  // FlowsCanvasPage's mount effect calls `setActiveFlow`, which resets
  // `composerDraft` to '' whenever `flowId` changes — always true when
  // arriving from a page that never set the active flow. Same drain shape as
  // the pendingSeedPrompt effect above, EXCEPT this hands the text to
  // `setComposerDraft` (a prefilled, user-reviewable draft) instead of
  // sending it, and never touches `composerAutoSend`. Reads the raw
  // (untrimmed) store value so the drained result is byte-identical to what
  // a direct `setComposerDraft(text)` call would have produced.
  useEffect(() => {
    if (!pendingComposerDraft) return;
    if (disabled) return; // wait until any active stream finishes, same gate as above
    const text = useAssistantStore.getState().pendingComposerDraft;
    setPendingComposerDraft(null);
    if (text) setComposerDraft(text);
  }, [pendingComposerDraft, disabled, setPendingComposerDraft, setComposerDraft]);

  const submit = async () => {
    // Guard on overLimit BEFORE clearing the draft so an over-length message is
    // never sent and the user's text is preserved for editing.
    if (!draft.trim() || disabled || overLimit) return;
    const msg = draft;
    setComposerDraft('');
    await sendUserText(msg);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submit();
  };

  const onStop = () => {
    abort();
    if (onRefetchConversation) void onRefetchConversation();
  };

  const placeholder = streaming?.pendingFormCallId
    ? t('panel.composer.disabledPlaceholder')
    : streaming
      ? t('panel.composer.streamingPlaceholder')
      : t('panel.composer.askAssist');

  return (
    <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-border bg-sidebar-bg p-3">
      <div className="flex flex-1 flex-col gap-1">
        <Textarea
          ref={inputRef}
          rows={1}
          resizable={false}
          value={draft}
          onChange={(e) => setComposerDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={t('panel.composer.inputAriaLabel')}
          aria-invalid={overLimit || undefined}
          className="w-full"
        />
        {overLimit && (
          <p role="alert" className="text-xs text-destructive">
            {t('panel.composer.tooLong', { max: ASSIST_MESSAGE_MAX_TEXT_LENGTH, count: draft.length })}
          </p>
        )}
      </div>
      {streamingNoForm ? (
        <DeleteButton
          type="button"
          onClick={onStop}
          aria-label={t('panel.composer.stopAriaLabel')}
        >
          <Square size={13} aria-hidden="true" />
          {t('panel.composer.stop')}
        </DeleteButton>
      ) : (
        <PrimaryButton
          type="submit"
          disabled={disabled || !draft.trim() || overLimit}
          aria-label={t('panel.composer.send')}
        >
          <Send size={13} aria-hidden="true" />
          {t('panel.composer.send')}
        </PrimaryButton>
      )}
    </form>
  );
}
