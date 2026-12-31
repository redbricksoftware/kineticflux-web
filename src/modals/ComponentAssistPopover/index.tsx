import { type FormEvent, useRef, useEffect, useCallback } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useRegisterOpenDialog } from '@/lib/openDialogs';
import { useComponentAssistStream } from './hooks/useComponentAssistStream';
import { useVertexAnchorPosition } from './hooks/useVertexAnchorPosition';
import { ProposalBlock } from './proposal-block';
import { humanizeAssistError } from '../AssistantPanel/humanizeAssistError';
import { IconButton, PrimaryButton, Textarea } from '@/components/ui';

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
 *
 * Positioning — `useVertexAnchorPosition` derives a live screen anchor from
 * the open vertex's xyflow position, re-rendering on pan/zoom/drag so the
 * popover stays attached to its source vertex instead of a screen position
 * snapshotted once at open-time. Falls back to the static top-right classes
 * when null (no vertex open, or its node hasn't mounted yet).
 */
export function ComponentAssistPopover({
  orgId,
  flowId,
  onApplyPatch,
  isSecretInput,
  settingsOf,
}: {
  orgId: string;
  flowId: string;
  onApplyPatch: (vertexId: string, applied: Record<string, unknown>) => void;
  isSecretInput?: (vertexId: string, name: string) => boolean | undefined;
  /** What the canvas has for the step, saved or not. */
  settingsOf?: (vertexId: string) => Record<string, unknown> | undefined;
}) {
  const { t } = useTranslation('assist');
  const openVertexId = useComponentAssistStore((s) => s.openVertexId);
  useRegisterOpenDialog(Boolean(openVertexId));
  const anchorPos = useVertexAnchorPosition(openVertexId);
  const userPrompt = useComponentAssistStore((s) => s.userPrompt);
  const setUserPrompt = useComponentAssistStore((s) => s.setUserPrompt);
  const streaming = useComponentAssistStore((s) => s.streaming);
  const proposal = useComponentAssistStore((s) => s.proposal);
  const error = useComponentAssistStore((s) => s.error);
  const close = useComponentAssistStore((s) => s.close);
  const stream = useComponentAssistStream(orgId, flowId);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  // Ref to the trigger element so focus can be restored on close.
  // The trigger is outside the canvas boundary and is set by the caller;
  // we track it as the element that had focus just before the popover opens.
  const triggerRef = useRef<Element | null>(null);

  // Capture the element that had focus just before this popover opens so we
  // can restore focus to it on close.
  useEffect(() => {
    if (openVertexId) {
      triggerRef.current = document.activeElement;
    }
  }, [openVertexId]);

  // Focus textarea when the popover opens (openVertexId transitions null→id).
  // Deps on `openVertexId` so the effect re-fires on every open, not just mount.
  useEffect(() => {
    if (openVertexId) {
      textareaRef.current?.focus();
    }
  }, [openVertexId]);

  // Restore focus to the trigger when the popover closes.
  const closeWithFocusRestore = useCallback(() => {
    close();
    if (triggerRef.current instanceof HTMLElement) {
      triggerRef.current.focus();
    }
    triggerRef.current = null;
  }, [close]);

  // Close on Escape.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeWithFocusRestore();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [closeWithFocusRestore]);

  // Close on outside-click, unless something would be lost with it: the canvas can be moved and other steps
  // looked at meanwhile, and the Assist button of another step asks first (web-027-05).
  useEffect(() => {
    if (!openVertexId || streaming || proposal || error || userPrompt.trim()) return;
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        closeWithFocusRestore();
      }
    };
    // Use capture phase so canvas drag handlers don't intercept first.
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [openVertexId, streaming, proposal, error, userPrompt, closeWithFocusRestore]);

  if (!openVertexId) return null;

  const submitted = streaming || !!proposal || !!error;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!userPrompt.trim()) return;
    await stream(openVertexId, userPrompt, settingsOf?.(openVertexId));
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={t('popover.ariaLabel')}
      className={
        anchorPos
          ? 'absolute z-30 w-80 rounded border bg-card-bg shadow-lg border-border'
          : 'absolute right-4 top-20 z-30 w-80 rounded border bg-card-bg shadow-lg border-border'
      }
      style={anchorPos ? { left: anchorPos.x, top: anchorPos.y } : undefined}
    >
      <div className="flex items-center justify-between border-b border-border px-2 py-1">
        <span className="flex items-center gap-1 text-sm font-semibold text-fg">
          <Sparkles size={14} aria-hidden="true" />
          {t('popover.assistThisNode')}
        </span>
        <IconButton
          type="button"
          onClick={closeWithFocusRestore}
          aria-label={t('popover.closeAriaLabel')}
        >
          <span data-slot="icon" aria-hidden="true">×</span>
        </IconButton>
      </div>
      {!submitted && (
        <form onSubmit={onSubmit} className="space-y-2 p-2">
          <Textarea
            ref={textareaRef}
            rows={3}
            placeholder={t('popover.placeholder')}
            aria-label={t('popover.inputAriaLabel')}
            value={userPrompt}
            onChange={(e) => setUserPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (userPrompt.trim()) void onSubmit(e as unknown as FormEvent);
              }
            }}
          />
          <PrimaryButton
            type="submit"
            disabled={!userPrompt.trim()}
          >
            {t('popover.ask')}
          </PrimaryButton>
        </form>
      )}
      {streaming && !proposal && !error && (
        <div className="p-2 text-xs text-muted-fg">{t('popover.thinking')}</div>
      )}
      {proposal && (
        <ProposalBlock
          vertexId={openVertexId}
          proposal={proposal}
          onApplyPatch={onApplyPatch}
          isSecretInput={(name) => isSecretInput?.(openVertexId, name)}
        />
      )}
      {error && (
        <div className="p-2 text-xs text-destructive">
          <div className="font-medium">{humanizeAssistError(error.code, t)}</div>
          <div className="text-[10px] text-muted-fg mt-0.5">{error.code}: {error.message}</div>
        </div>
      )}
    </div>
  );
}
