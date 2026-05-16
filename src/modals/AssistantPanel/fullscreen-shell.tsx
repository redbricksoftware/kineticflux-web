import { useEffect } from 'react';
import { Header } from './header';
import { ConversationThread } from './conversation-thread';
import { Composer } from './composer';
import { PipelinePane } from './PipelinePane/PipelinePane';
import { useAssistContext } from './hooks/useAssistContext';
import { useAssistantStore } from '@/stores/assistantStore';
import { useGreet } from './hooks/useGreet';
import { useAssistConversation } from './hooks/useAssistConversation';

/**
 * Fullscreen takeover layout — 2/3 chat column on the left, 1/3 read-only
 * pipeline pane on the right. The pipeline pane shows a vertical mini-canvas
 * of the current flow with live status borders driven by SSE, plus a
 * per-vertex inspector drawer with an "Ask Assist to fix" affordance on
 * failure.
 *
 * Auto-greet: when the user enters fullscreen with an empty conversation
 * (e.g. via "Build with Assist" from the templates modal), fire `useGreet`
 * once. Gated on `q.isSuccess` to prevent a POST /assist/greet racing the
 * initial GET /assist/conversation — for a flow with a populated conversation
 * the GET would return messages and greet is a no-op, but without the gate a
 * 409 would be fired and swallowed, producing noise. PanelShell deliberately
 * does NOT do this — slide-out mode stays silent until the user types.
 */
export function FullscreenShell() {
  const { orgId, flowId } = useAssistContext();
  const messagesLength = useAssistantStore((s) => s.messages.length);
  const greet = useGreet(orgId, flowId);
  const q = useAssistConversation(orgId, flowId);

  useEffect(() => {
    if (q.isSuccess && messagesLength === 0) void greet();
    // Gate on q.isSuccess so we don't race the initial GET. useGreet swallows
    // 409 if a stale conversation already greeted.
  }, [q.isSuccess, messagesLength, greet]);

  return (
    <div className="fixed bottom-0 left-52 right-0 top-11 z-50 grid grid-cols-3 bg-bg">
      <div className="col-span-2 flex flex-col border-r border-border">
        <Header orgId={orgId} flowId={flowId} />
        <div className="flex-1 overflow-y-auto">
          <ConversationThread orgId={orgId} flowId={flowId} />
        </div>
        <Composer orgId={orgId} flowId={flowId} />
      </div>
      <div className="col-span-1 bg-sidebar-bg">
        <PipelinePane orgId={orgId} flowId={flowId} />
      </div>
    </div>
  );
}
