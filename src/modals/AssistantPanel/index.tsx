import { useEffect } from 'react';
import { useAssistantStore } from '@/stores/assistantStore';
import { Header } from './header';
import { ConversationThread } from './conversation-thread';
import { Composer } from './composer';
import { PipelinePane } from './PipelinePane/PipelinePane';
import { useAssistContext } from './hooks/useAssistContext';
import { useAssistConversation } from './hooks/useAssistConversation';
import { useGreet } from './hooks/useGreet';

interface Props {
  /** The canvas behind the panel has edits that are not saved. */
  canvasDirty: boolean;
}

/**
 * Top-level Assist panel mount. Reads `layoutMode` from the assistant store
 * and renders nothing / the side panel / the fullscreen takeover.
 *
 * Mount-stable shell (bug #23): the Header + ConversationThread + Composer
 * subtree stays mounted across panel ↔ fullscreen toggles — only the outer
 * container classes change and PipelinePane conditionally mounts in
 * fullscreen. Pre-fix, the two modes rendered as separate component trees
 * (PanelShell vs FullscreenShell), so toggling unmounted ConversationThread
 * and re-fired `useAssistConversation`'s loader effect, which clobbered the
 * SSE-built `messages` in the store with the stale cached payload from the
 * initial GET /assist/conversation.
 *
 * Auto-greet: when the user enters fullscreen with an empty conversation
 * (e.g. via "Build with Assist" from the templates modal), fire `useGreet`
 * once. Gated on `q.isSuccess` to prevent a POST /assist/greet racing the
 * initial GET — for a flow with a populated conversation the GET returns
 * messages and greet is a no-op, but without the gate a 409 would be fired
 * and swallowed, producing noise. Panel (dock) mode deliberately does NOT
 * auto-greet — slide-out mode stays silent until the user types.
 */
export function AssistantPanel({ canvasDirty }: Props) {
  const mode = useAssistantStore((s) => s.layoutMode);
  if (mode === 'closed') return null;
  return <AssistantPanelInner canvasDirty={canvasDirty} />;
}

function AssistantPanelInner({ canvasDirty }: Props) {
  const { orgId, flowId } = useAssistContext();
  const mode = useAssistantStore((s) => s.layoutMode);
  const messagesLength = useAssistantStore((s) => s.messages.length);
  const q = useAssistConversation(orgId, flowId);
  const greet = useGreet(orgId, flowId);

  useEffect(() => {
    if (mode !== 'fullscreen') return;
    if (q.isSuccess && messagesLength === 0) void greet();
  }, [mode, q.isSuccess, messagesLength, greet]);

  const isFullscreen = mode === 'fullscreen';

  return (
    <aside
      className={
        isFullscreen
          ? // grid-rows-1 == grid-template-rows: minmax(0,1fr): bounds the single
            // row to the fixed-height aside so each column gets a definite height
            // its inner scroll regions can shrink within (without it the row is
            // auto-sized to content and overflows the viewport).
            'fixed bottom-0 left-52 right-0 top-11 z-50 grid grid-cols-3 grid-rows-1 bg-bg'
          : 'fixed bottom-0 right-0 top-11 z-40 flex w-[400px] flex-col border-l border-border bg-bg shadow-lg'
      }
    >
      {/* min-h-0 is required on this flex/grid child: without it the default
          min-height:auto sizes it to its content (all messages), which pushes the
          Composer off the bottom of the fixed aside and stops the thread from
          scrolling. */}
      <div
        className={
          isFullscreen
            ? 'col-span-2 flex min-h-0 flex-col border-r border-border'
            : 'flex min-h-0 flex-1 flex-col'
        }
      >
        <Header orgId={orgId} flowId={flowId} />
        {/* Bounded flex passthrough; ConversationThread's inner div is the single
            scroller (it carries the ref + auto-scroll logic). */}
        <div className="flex min-h-0 flex-1 flex-col">
          <ConversationThread orgId={orgId} flowId={flowId} />
        </div>
        <Composer orgId={orgId} flowId={flowId} onRefetchConversation={q.refetch} />
      </div>
      {isFullscreen && (
        <div className="col-span-1 min-h-0 overflow-y-auto bg-sidebar-bg">
          <PipelinePane orgId={orgId} flowId={flowId} canvasDirty={canvasDirty} />
        </div>
      )}
    </aside>
  );
}
