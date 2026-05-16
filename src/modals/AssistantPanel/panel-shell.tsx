import { Header } from './header';
import { ConversationThread } from './conversation-thread';
import { Composer } from './composer';
import { useAssistContext } from './hooks/useAssistContext';

/**
 * Right-side dock layout. 400px wide, full height, sticks above canvas (z-40).
 */
export function PanelShell() {
  const { orgId, flowId } = useAssistContext();
  return (
    <aside className="fixed bottom-0 right-0 top-11 z-40 flex w-[400px] flex-col border-l border-border bg-bg shadow-lg">
      <Header orgId={orgId} flowId={flowId} />
      <div className="flex-1 overflow-y-auto">
        <ConversationThread orgId={orgId} flowId={flowId} />
      </div>
      <Composer orgId={orgId} flowId={flowId} />
    </aside>
  );
}
