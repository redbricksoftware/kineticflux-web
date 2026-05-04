import { useEffect } from 'react';
import { Header } from './header';
import { ConversationThread } from './conversation-thread';
import { Composer } from './composer';
import { useAssistContext } from './hooks/useAssistContext';
import { useAssistantStore } from '@/stores/assistantStore';
import { useGreet } from './hooks/useGreet';

/**
 * Fullscreen takeover layout — 2/3 chat column on the left, 1/3 read-only flow
 * preview placeholder on the right (Phase 1 stub; T32+ may flesh it out).
 *
 * Auto-greet: when the user enters fullscreen with an empty conversation
 * (e.g. via "Build with Assist" from the templates modal), fire `useGreet`
 * once. The hook is idempotent and swallows 409 if a stale conversation
 * already greeted, so re-firing on remount is safe. PanelShell deliberately
 * does NOT do this — slide-out mode stays silent until the user types.
 */
export function FullscreenShell() {
  const { orgId, flowId } = useAssistContext();
  const messagesLength = useAssistantStore((s) => s.messages.length);
  const greet = useGreet(orgId, flowId);

  useEffect(() => {
    if (messagesLength === 0) void greet();
    // We deliberately depend on messagesLength === 0 to avoid re-firing once
    // messages arrive. useGreet swallows 409 if a stale conversation already
    // greeted.
  }, [messagesLength, greet]);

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
