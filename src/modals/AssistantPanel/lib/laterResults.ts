import type { PanelBlock, PanelMessage } from '@/api/assist/types';

export type ToolCallBlock = Extract<PanelBlock, { kind: 'tool-call' }>;
export type ToolResultBlock = Extract<PanelBlock, { kind: 'tool-result' }>;

/**
 * The results that are in a later message than their call: after a confirmation or a form, svc goes on in a new
 * message, and does not repeat the call there. By the block of the call (web-051-05).
 */
export function laterResults(messages: PanelMessage[]): ReadonlyMap<ToolCallBlock, ToolResultBlock> {
  const open: { call: ToolCallBlock; message: PanelMessage }[] = [];
  const later = new Map<ToolCallBlock, ToolResultBlock>();
  for (const message of messages) {
    for (const block of message.blocks) {
      if (block.kind === 'tool-call') open.push({ call: block, message });
      if (block.kind !== 'tool-result') continue;
      const i = open.findIndex(({ call }) => call.callId === block.callId);
      if (i === -1) continue;
      const [asked] = open.splice(i, 1);
      if (asked!.message !== message) later.set(asked!.call, block);
    }
  }
  return later;
}
