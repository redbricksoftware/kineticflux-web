import { useRef, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { useAssistantStore } from '../../stores/assistantStore';
import { useAssistConversation } from './hooks/useAssistConversation';
import { TextBlock } from './blocks/TextBlock';
import { ToolCallBlock } from './blocks/ToolCallBlock';
import { ToolResultBlock } from './blocks/ToolResultBlock';
import { ErrorBlock } from './blocks/ErrorBlock';
import { FormPromptBlock } from './blocks/FormPromptBlock';
import { FormSubmissionBlock } from './blocks/FormSubmissionBlock';
import { ProServiceQuoteSuggestionCard } from '../../components/proServiceQuote/ProServiceQuoteSuggestionCard';
import { ProServiceQuoteSubmitModal } from '../../components/proServiceQuote/ProServiceQuoteSubmitModal';
import { AssistToolNameENUM } from '../../api/assist/types';
import type { AssistMessageBlock } from '../../api/assist/types';

interface Props {
  orgId: string;
  flowId: string;
}

export function ConversationThread({ orgId, flowId }: Props) {
  const messages = useAssistantStore((s) => s.messages);
  useAssistConversation(orgId, flowId);
  const navigate = useNavigate();

  const containerRef = useRef<HTMLDivElement>(null);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);

  const lastBlocksLength = messages.at(-1)?.blocks.length ?? 0;

  useEffect(() => {
    if (pinnedToBottom && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, lastBlocksLength, pinnedToBottom]);

  const onScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinnedToBottom(distanceFromBottom < 50);
  };

  const openQuoteModal = useCallback(() => setQuoteModalOpen(true), []);

  return (
    <>
      <div ref={containerRef} onScroll={onScroll} className="space-y-3 overflow-y-auto p-4">
        {messages.map((m) => {
          const isUser = m.role === 'USER';
          return (
            <div
              key={m.id}
              data-role={m.role}
              className={isUser ? 'flex flex-col items-end' : 'flex flex-col items-start'}
            >
              <div
                className={
                  isUser
                    ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-fg shadow-sm'
                    : 'max-w-[95%] text-sm text-fg'
                }
              >
                {m.blocks.map((b, i) =>
                  renderBlock(b, m.id, orgId, flowId, i, m.blocks, openQuoteModal),
                )}
              </div>
            </div>
          );
        })}
      </div>
      <ProServiceQuoteSubmitModal
        open={quoteModalOpen}
        orgId={orgId}
        flowId={flowId}
        onClose={() => setQuoteModalOpen(false)}
        onSubmitted={(qid) => {
          setQuoteModalOpen(false);
          navigate(`/quotes/${qid}`);
        }}
      />
    </>
  );
}

function renderBlock(
  b: AssistMessageBlock,
  messageId: string,
  orgId: string,
  flowId: string,
  idx: number,
  allBlocks: AssistMessageBlock[],
  onRequestQuote: () => void,
) {
  switch (b.kind) {
    case 'text':
      return <TextBlock key={idx} text={b.text} />;
    case 'tool-call':
      return <ToolCallBlock key={idx} toolName={b.toolName} args={b.args} />;
    case 'tool-result': {
      // Look up the paired tool-call by callId to determine the tool name.
      const paired = allBlocks.find(
        (x): x is Extract<AssistMessageBlock, { kind: 'tool-call' }> =>
          x.kind === 'tool-call' && x.callId === b.callId,
      );
      if (paired?.toolName === AssistToolNameENUM.SUGGEST_PRO_SERVICE_QUOTE) {
        const result = b.result as { reason?: string };
        const reason = result?.reason ?? '';
        return (
          <ProServiceQuoteSuggestionCard key={idx} reason={reason} onRequest={onRequestQuote} />
        );
      }
      return <ToolResultBlock key={idx} result={b.result} />;
    }
    case 'form-prompt':
      return (
        <FormPromptBlock
          key={idx}
          messageId={messageId}
          callId={b.callId}
          form={b.form}
          orgId={orgId}
          flowId={flowId}
        />
      );
    case 'form-submission':
      return <FormSubmissionBlock key={idx} values={b.values} />;
    case 'error':
      return <ErrorBlock key={idx} code={b.code} message={b.message} />;
  }
}
