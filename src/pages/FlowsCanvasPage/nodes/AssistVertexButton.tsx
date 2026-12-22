import { type MouseEvent, useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useAssistAvailability } from '@/hooks/useAssistAvailability';
import { useActiveOrgId } from '@/auth/useActiveOrgId';

interface Props {
  vertexId: string;
  assistEnabled: boolean | undefined;
}

/**
 * Per-vertex button that opens the (single-instance) Component Assist
 * popover for this vertex.
 *
 * Visibility — the button is hidden when:
 *   - the vertex's manifest opts out via `assistEnabled === false`, OR
 *   - the org's Assist availability check returns unavailable.
 * Default (`undefined` / `true`) defers to availability.
 *
 * Single-instance discipline — only one popover is ever open. If a different
 * vertex's popover is open, an inline confirm renders above the button instead
 * of using native window.confirm (which is jarring in a flow editor). The
 * confirm auto-dismisses after 4 seconds or on click-outside.
 *
 * `stopPropagation` keeps the click from selecting/dragging the xyflow node.
 *
 * Popover positioning — this button only opens the popover (`open(vertexId)`);
 * it no longer computes an anchor. `ComponentAssistPopover` derives its own
 * live screen position from the open vertex via `useVertexAnchorPosition`, so
 * it keeps tracking the vertex through pan/zoom/drag rather than freezing a
 * position snapshotted at click-time.
 */
export function AssistVertexButton({ vertexId, assistEnabled }: Props) {
  const { t } = useTranslation('canvas');
  const openVertexId = useComponentAssistStore((s) => s.openVertexId);
  const open = useComponentAssistStore((s) => s.open);
  const [confirmPending, setConfirmPending] = useState(false);
  const orgId = useActiveOrgId();
  const { available } = useAssistAvailability(orgId ?? undefined, 'org');

  // Auto-dismiss confirm after 4 seconds.
  useEffect(() => {
    if (!confirmPending) return;
    const t = setTimeout(() => setConfirmPending(false), 4000);
    return () => clearTimeout(t);
  }, [confirmPending]);

  if (assistEnabled === false) return null;
  if (!available) return null;

  const isOpen = openVertexId === vertexId;

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (openVertexId && openVertexId !== vertexId) {
      setConfirmPending(true);
      return;
    }
    open(vertexId);
  };

  const onConfirmYes = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setConfirmPending(false);
    open(vertexId);
  };

  const onConfirmCancel = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setConfirmPending(false);
  };

  return (
    <div className="relative inline-flex flex-col items-end">
      {confirmPending && (
        <div
          className="absolute bottom-full mb-1 right-0 z-50 w-52 rounded border border-border bg-card-bg text-fg p-2 shadow-md text-xs"
          data-testid="assist-vertex-confirm"
        >
          <p className="mb-1.5 leading-snug">
            {t('node.assist.confirmClose')}
          </p>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={onConfirmCancel}
              className="rounded border border-border px-2 py-0.5 hover:bg-muted"
            >
              {t('node.assist.confirmCancel')}
            </button>
            <button
              type="button"
              onClick={onConfirmYes}
              className="rounded border border-border bg-fg px-2 py-0.5 text-bg hover:opacity-90"
              data-testid="assist-vertex-confirm-yes"
            >
              {t('node.assist.confirmYes')}
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={onClick}
        title={t('node.assist.title')}
        aria-label={t('node.assist.ariaLabel')}
        aria-pressed={isOpen}
        data-testid="assist-vertex-button"
        className={`pointer-events-auto inline-flex h-5 w-5 items-center justify-center rounded hover:bg-muted hover:text-fg ${isOpen ? 'bg-muted text-fg' : 'text-muted-fg'}`}
      >
        <Sparkles size={12} />
      </button>
    </div>
  );
}
