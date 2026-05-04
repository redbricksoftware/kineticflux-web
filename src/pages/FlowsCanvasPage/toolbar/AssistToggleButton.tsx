import { Sparkles } from 'lucide-react';
import { useAssistantStore } from '@/stores/assistantStore';

/**
 * Toggle button for the Assist side panel. Lives inside the existing canvas
 * toolbar group (alongside Run / Save / Save-as-Template). Visibility gating
 * (FLOW_EDIT) is performed by the parent toolbar, matching how the canvas
 * page already gates Save/Run via `useAuthStore.hasPermission`.
 */
export function AssistToggleButton() {
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  const open = useAssistantStore((s) => s.open);
  const close = useAssistantStore((s) => s.close);
  const isOpen = layoutMode !== 'closed';
  return (
    <button
      type="button"
      aria-pressed={isOpen}
      aria-label="Toggle Assist"
      title="Toggle Assist"
      data-testid="assist-toggle-button"
      onClick={() => (isOpen ? close() : open('panel'))}
      className={`rounded-md border border-border px-2 py-1.5 text-sm font-medium hover:bg-accent ${isOpen ? 'bg-zinc-100 text-zinc-900' : 'bg-background text-foreground'}`}
    >
      <Sparkles className="h-4 w-4" />
    </button>
  );
}
