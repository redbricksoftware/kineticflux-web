import { type FormEvent, useRef, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useComponentAssistStream } from './hooks/useComponentAssistStream';
import { ProposalBlock } from './proposal-block';
import { humanizeAssistError } from '../AssistantPanel/humanizeAssistError';

/**
 * Single-instance popover for the per-vertex "✦ Assist this node" feature.
 *
 * Mounts once on `FlowsCanvasPage`; renders nothing when no vertex is open.
 * The vertex-level ✦ button (`AssistVertexButton`) drives `open(vertexId)` on
 * the shared `componentAssistStore`, which this popover subscribes to so only
 * one popover is ever visible regardless of how many vertices exist.
 *
 * The form submits the user's prompt to `useComponentAssistStream`, which
 * POSTs to `/component-assist/stream` and pushes a single `tool-result`
 * (proposal) or `error` event back into the store. While the stream is
 * in-flight we render a "Thinking…" affordance; once a proposal arrives we
 * delegate to `ProposalBlock` for the Apply / Dismiss actions.
 *
 * "Submitted" (i.e. swap the form for streaming/proposal/error UI) is derived
 * from store state — `streaming || proposal || error` — rather than tracked
 * separately. This avoids a desync where Dismiss inside ProposalBlock would
 * leave a stale local `submitted=true`, hiding the form on re-open.
 */
export function ComponentAssistPopover({
  orgId,
  flowId,
  onApplyPatch,
}: {
  orgId: string;
  flowId: string;
  onApplyPatch: (vertexId: string, applied: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation('assist');
  const openVertexId = useComponentAssistStore((s) => s.openVertexId);
  const anchorPos = useComponentAssistStore((s) => s.anchorPos);
  const userPrompt = useComponentAssistStore((s) => s.userPrompt);
  const setUserPrompt = useComponentAssistStore((s) => s.setUserPrompt);
  const streaming = useComponentAssistStore((s) => s.streaming);
  const proposal = useComponentAssistStore((s) => s.proposal);
  const error = useComponentAssistStore((s) => s.error);
  const close = useComponentAssistStore((s) => s.close);
  const stream = useComponentAssistStream(orgId, flowId);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Focus textarea on open.
  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  // Close on Escape.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [close]);

  if (!openVertexId) return null;

  const submitted = streaming || !!proposal || !!error;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!userPrompt.trim()) return;
    await stream(openVertexId, userPrompt);
  };

  return (
    <div
      role="dialog"
      aria-label={t('popover.ariaLabel')}
      className={
        anchorPos
          ? 'absolute z-30 w-80 rounded border bg-white shadow-lg'
          : 'absolute right-4 top-20 z-30 w-80 rounded border bg-white shadow-lg'
      }
      style={anchorPos ? { left: anchorPos.x, top: anchorPos.y } : undefined}
    >
      <div className="flex items-center justify-between border-b px-2 py-1">
        <span className="flex items-center gap-1 text-sm font-semibold">
          <Sparkles size={14} aria-hidden="true" />
          {t('popover.assistThisNode')}
        </span>
        <button
          type="button"
          onClick={close}
          aria-label={t('popover.closeAriaLabel')}
          className="text-sm"
        >
          ×
        </button>
      </div>
      {!submitted && (
        <form onSubmit={onSubmit} className="space-y-2 p-2">
          <textarea
            ref={textareaRef}
            rows={3}
            placeholder={t('popover.placeholder')}
            value={userPrompt}
            onChange={(e) => setUserPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (userPrompt.trim()) void onSubmit(e as unknown as FormEvent);
              }
            }}
            className="w-full rounded border px-2 py-1 text-sm"
          />
          <button
            type="submit"
            disabled={!userPrompt.trim()}
            className="rounded border px-2 py-1 text-sm disabled:opacity-50"
          >
            {t('popover.ask')}
          </button>
        </form>
      )}
      {streaming && !proposal && !error && (
        <div className="p-2 text-xs text-gray-500">{t('popover.thinking')}</div>
      )}
      {proposal && (
        <ProposalBlock
          vertexId={openVertexId}
          proposal={proposal}
          onApplyPatch={onApplyPatch}
        />
      )}
      {error && (
        <div className="p-2 text-xs text-red-700">
          <div className="font-medium">{humanizeAssistError(error.code)}</div>
          <div className="text-[10px] text-red-500 mt-0.5">{error.code}: {error.message}</div>
        </div>
      )}
    </div>
  );
}
