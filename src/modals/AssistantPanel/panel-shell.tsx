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
    <aside className="fixed right-0 top-0 h-full w-[400px] border-l bg-white flex flex-col z-40">
      <Header orgId={orgId} flowId={flowId} />
      <div className="flex-1 overflow-y-auto">
        <ConversationThread orgId={orgId} flowId={flowId} />
      </div>
      <Composer orgId={orgId} flowId={flowId} />
    </aside>
  );
}
