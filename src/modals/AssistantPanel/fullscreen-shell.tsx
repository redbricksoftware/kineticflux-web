import { Header } from './header';
import { ConversationThread } from './conversation-thread';
import { Composer } from './composer';
import { useAssistContext } from './hooks/useAssistContext';

/**
 * Fullscreen takeover layout — 2/3 chat column on the left, 1/3 read-only flow
 * preview placeholder on the right (Phase 1 stub; T32+ may flesh it out).
 */
export function FullscreenShell() {
  const { orgId, flowId } = useAssistContext();
  return (
    <div className="fixed inset-0 grid grid-cols-3 bg-white z-50">
      <div className="col-span-2 flex flex-col border-r">
        <Header orgId={orgId} flowId={flowId} />
        <div className="flex-1 overflow-y-auto">
          <ConversationThread orgId={orgId} flowId={flowId} />
        </div>
        <Composer orgId={orgId} flowId={flowId} />
      </div>
      <div className="col-span-1 p-4 text-sm text-gray-500">
        Flow preview (read-only) — Phase 1 placeholder.
      </div>
    </div>
  );
}
