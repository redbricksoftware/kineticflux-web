// stub — replaced by T28 (web composer + thread + 5 block renderers).
// DELETE this file when T28 lands the real ConversationThread implementation.

interface Props {
  orgId: string;
  flowId: string;
}

export function ConversationThread(_props: Props) {
  return (
    <div className="p-3 text-xs text-gray-400">Conversation thread (T28)</div>
  );
}
