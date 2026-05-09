import { useAssistantStore } from '@/stores/assistantStore';
import { postReset } from '@/api/assist';
import { formatCostCeil2 } from '@kineticflux/shared-dto/dist/shared/utils/formatCost';

interface Props {
  orgId: string;
  flowId: string;
}

/**
 * Header bar for both PanelShell and FullscreenShell. Owns:
 *   - Total cost label (sum of per-message `costUsd` in the active conversation)
 *   - Layout toggle (panel <-> fullscreen)
 *   - Reset (POST /assist/reset, replaces current conversation)
 *   - Close (sets layoutMode = 'closed')
 */
export function Header({ orgId, flowId }: Props) {
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  const setLayout = useAssistantStore((s) => s.setLayout);
  const close = useAssistantStore((s) => s.close);
  const totalCostUsd = useAssistantStore((s) => s.totalCostUsd);
  const setConversation = useAssistantStore((s) => s.setConversation);

  const onReset = async () => {
    const c = await postReset(orgId, flowId);
    setConversation(c.id, c.messages);
  };

  return (
    <div className="flex items-center justify-between border-b px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="font-semibold">Assist</span>
        <span
          title="Total assistant cost in this conversation"
          className="text-xs text-gray-500"
        >
          {formatCostCeil2(totalCostUsd)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="text-xs underline"
          aria-label={layoutMode === 'panel' ? 'Switch to fullscreen' : 'Switch to panel'}
          onClick={() =>
            setLayout(layoutMode === 'panel' ? 'fullscreen' : 'panel')
          }
        >
          {layoutMode === 'panel' ? 'Fullscreen' : 'Panel'}
        </button>
        <button
          type="button"
          className="text-xs underline"
          aria-label="Reset conversation"
          onClick={onReset}
        >
          Reset
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={close}
          className="text-lg leading-none"
        >
          ×
        </button>
      </div>
    </div>
  );
}
