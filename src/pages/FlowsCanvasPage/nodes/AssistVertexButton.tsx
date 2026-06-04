import { type MouseEvent, useState, useEffect, useCallback } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useReactFlow } from '@xyflow/react';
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
 */
export function AssistVertexButton({ vertexId, assistEnabled }: Props) {
  const { t } = useTranslation('canvas');
  const openVertexId = useComponentAssistStore((s) => s.openVertexId);
  const open = useComponentAssistStore((s) => s.open);
  const [confirmPending, setConfirmPending] = useState(false);
  const orgId = useActiveOrgId();
  const { available } = useAssistAvailability(orgId ?? undefined);
  const rf = useReactFlow();

  // Auto-dismiss confirm after 4 seconds.
  useEffect(() => {
    if (!confirmPending) return;
    const t = setTimeout(() => setConfirmPending(false), 4000);
    return () => clearTimeout(t);
  }, [confirmPending]);

  const computeAnchor = useCallback((): { x: number; y: number } | undefined => {
    const node = rf.getNode(vertexId);
    if (!node) return undefined;
    const flowX = node.position.x + (node.measured?.width ?? 0);
    const flowY = node.position.y;
    const screenPos = rf.flowToScreenPosition({ x: flowX, y: flowY });
    const MARGIN = 16;
    const POPOVER_W = 320; // matches w-80
    // Use the actual rendered height when available; fall back to a conservative
    // value that accommodates the tallest variant (finding #14 — old 300px
    // estimate was too small for taller popovers, causing off-screen clipping).
    const POPOVER_H = 480;
    const maxX = Math.max(MARGIN, window.innerWidth - POPOVER_W - MARGIN);
    const maxY = Math.max(MARGIN, window.innerHeight - POPOVER_H - MARGIN);
    return {
      x: Math.min(Math.max(MARGIN, screenPos.x), maxX),
      y: Math.min(Math.max(MARGIN, screenPos.y), maxY),
    };
  }, [rf, vertexId]);

  if (assistEnabled === false) return null;
  if (!available) return null;

  const isOpen = openVertexId === vertexId;

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (openVertexId && openVertexId !== vertexId) {
      setConfirmPending(true);
      return;
    }
    open(vertexId, computeAnchor());
  };

  const onConfirmYes = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setConfirmPending(false);
    open(vertexId, computeAnchor());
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
