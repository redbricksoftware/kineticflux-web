import { useRef, useState, useEffect } from 'react';
import { useAssistantStore } from '../../stores/assistantStore';
import { useAssistConversation } from './hooks/useAssistConversation';
import { TextBlock } from './blocks/TextBlock';
import { ToolCallBlock } from './blocks/ToolCallBlock';
import { ToolResultBlock } from './blocks/ToolResultBlock';
import { ErrorBlock } from './blocks/ErrorBlock';
import { FormPromptBlock } from './blocks/FormPromptBlock';
import { FormSubmissionBlock } from './blocks/FormSubmissionBlock';
import { formatCostCeil2 } from '@kineticflux/shared-dto/dist/shared/utils/formatCost';
import type { AssistMessageBlock } from '../../api/assist/types';

interface Props {
  orgId: string;
  flowId: string;
}

export function ConversationThread({ orgId, flowId }: Props) {
  const messages = useAssistantStore((s) => s.messages);
  useAssistConversation(orgId, flowId);

  const containerRef = useRef<HTMLDivElement>(null);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);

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

  return (
    <div ref={containerRef} onScroll={onScroll} className="overflow-y-auto p-3 space-y-4">
      {messages.map((m) => (
        <div key={m.id} data-role={m.role} className="text-sm">
          {m.blocks.map((b, i) => renderBlock(b, m.id, orgId, flowId, i))}
          {m.costUsd && Number.isFinite(Number(m.costUsd)) && (
            <div
              className="text-[10px] text-gray-400 mt-1"
              title={`${m.inputTokens} in / ${m.outputTokens} out`}
            >
              {formatCostCeil2(m.costUsd)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function renderBlock(
  b: AssistMessageBlock,
  messageId: string,
  orgId: string,
  flowId: string,
  idx: number,
) {
  switch (b.kind) {
    case 'text':
      return <TextBlock key={idx} text={b.text} />;
    case 'tool-call':
      return <ToolCallBlock key={idx} toolName={b.toolName} args={b.args} />;
    case 'tool-result':
      return <ToolResultBlock key={idx} result={b.result} />;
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
