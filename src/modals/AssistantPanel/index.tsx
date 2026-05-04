import { useAssistantStore } from '@/stores/assistantStore';
import { PanelShell } from './panel-shell';
import { FullscreenShell } from './fullscreen-shell';

/**
 * Top-level Assist panel mount. Reads `layoutMode` from the assistant store
 * and renders nothing / the side panel / the fullscreen takeover accordingly.
 *
 * Mounted from the canvas page (T31). The toolbar button (T31) drives layout
 * via `useAssistantStore().open(...)`.
 */
export function AssistantPanel() {
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  if (layoutMode === 'closed') return null;
  if (layoutMode === 'fullscreen') return <FullscreenShell />;
  return <PanelShell />;
}
