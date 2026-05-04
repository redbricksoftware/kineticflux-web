import type { MouseEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { useComponentAssistStore } from '@/stores/componentAssistStore';

interface Props {
  vertexId: string;
  assistEnabled: boolean | undefined;
}

/**
 * Per-vertex ✦ button that opens the (single-instance) Component Assist
 * popover for this vertex.
 *
 * Visibility — the button is hidden when the vertex's manifest opts out via
 * `assistEnabled === false`. Default (`undefined` / `true`) shows it.
 *
 * Single-instance discipline — only one popover is ever open. If a different
 * vertex's popover is open we ask the user to confirm closing it before
 * stealing focus; otherwise we just `open(vertexId)`. `stopPropagation` keeps
 * the click from selecting/dragging the underlying xyflow node.
 */
export function AssistVertexButton({ vertexId, assistEnabled }: Props) {
  const openVertexId = useComponentAssistStore((s) => s.openVertexId);
  const open = useComponentAssistStore((s) => s.open);
  if (assistEnabled === false) return null;
  const isOpen = openVertexId === vertexId;
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (openVertexId && openVertexId !== vertexId) {
      // eslint-disable-next-line no-alert
      if (!confirm('Close the open Assist popover?')) return;
    }
    open(vertexId);
  };
  return (
    <button
      type="button"
      onClick={onClick}
      title="Ask Assist about this node"
      aria-label="Ask Assist about this node"
      data-testid="assist-vertex-button"
      aria-pressed={isOpen}
      className={`inline-flex h-5 w-5 items-center justify-center rounded hover:bg-zinc-100 hover:text-zinc-900 ${isOpen ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-500'}`}
    >
      <Sparkles size={12} />
    </button>
  );
}
