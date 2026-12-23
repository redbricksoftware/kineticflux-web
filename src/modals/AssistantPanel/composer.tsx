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
  // Distinct name from the `flowId` PROP below — the STORE's own tracked
  // active flow is what the drain effect must watch (see that effect for why).
  const storeFlowId = useAssistantStore((s) => s.flowId);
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
    if (!pendingSeedPrompt || pendingSeedPrompt.flowId !== flowId) return;
    if (disabled) return; // wait until any active stream finishes
    const text = useAssistantStore.getState().pendingSeedPrompt?.text.trim() ?? '';
    setPendingSeedPrompt(null);
    if (text) void sendUserText(text);
  }, [pendingSeedPrompt, flowId, disabled, sendUserText, setPendingSeedPrompt]);

  // Convergent, re-applying drain for the cross-page composer-draft handoff
  // (AUTODIAG Task 7 review, round 3 — see `pendingComposerDraft`'s doc
  // comment in assistantStore.ts for the two prior, eventually-racy designs
  // this replaced: round 1's plain drain-on-mount effect raced
  // setActiveFlow's own reset when both mounted in the same commit; round
  // 2's atomic in-setActiveFlow drain was consume-once and couldn't survive
  // React StrictMode's mount→cleanup→mount cycle re-firing the wipe after
  // the one-shot drain had already fired and cleared itself).
  //
  // Re-reads LIVE state via `getState()` (not the subscribed closures below
  // — same StrictMode-safe idiom as the pendingSeedPrompt effect above) every
  // time ANY of its three dependencies changes, and re-applies `pending.text`
  // via a raw `useAssistantStore.setState` call — bypassing `setComposerDraft`,
  // which would otherwise immediately clear the very value just applied (see
  // that action's doc comment) — whenever it observes `composerDraft` has
  // drifted from the pending text while `flowId` still matches the
  // destination. It NEVER clears `pendingComposerDraft` itself.
  //
  // Convergence: any wipe (StrictMode's cleanup, a setActiveFlow reset, or
  // any other ordering variant) changes `composerDraft`, which re-fires this
  // effect and re-applies — the loop provably terminates because the re-run
  // condition (`composerDraft !== pending.text`) goes false the instant it
  // applies. The pending handoff itself dies only via a divergent
  // `setComposerDraft` call (user edit, send, or an unrelated prefill) or
  // `setActiveFlow`'s stale-flow-mismatch hygiene — never via this effect.
  useEffect(() => {
    const state = useAssistantStore.getState();
    const pending = state.pendingComposerDraft;
    if (pending && pending.flowId === state.flowId && state.composerDraft !== pending.text) {
      useAssistantStore.setState({ composerDraft: pending.text });
    }
  }, [pendingComposerDraft, storeFlowId, draft]);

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
