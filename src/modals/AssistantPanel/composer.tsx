import { useState } from 'react';
import { useAssistantStore } from '../../stores/assistantStore';
import { useAssistStream } from './hooks/useAssistStream';

interface Props {
  orgId: string;
  flowId: string;
}

export function Composer({ orgId, flowId }: Props) {
  const [text, setText] = useState('');
  const streaming = useAssistantStore((s) => s.streaming);
  const { sendUserText } = useAssistStream(orgId, flowId);
  const disabled = Boolean(streaming?.pendingFormCallId);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || disabled) return;
    const t = text;
    setText('');
    await sendUserText(t);
  };

  return (
    <form onSubmit={onSubmit} className="border-t p-3 flex gap-2">
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        placeholder={disabled ? 'Submit the form above to continue…' : 'Ask Assist'}
        className="flex-1 border rounded px-2 py-1"
      />
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        className="px-3 py-1 border rounded"
      >
        Send
      </button>
    </form>
  );
}
