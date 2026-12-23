import type { PanelBlock, PanelMessage } from '@/api/assist/types';

const isSecretOf = (vertexId: string) => (b: PanelBlock) => b.kind === 'trigger-secret' && b.vertexId === vertexId;

/**
 * The messages of a conversation as svc has them, with what only the screen has:
 * - the answer so far, while svc has not stored it yet (it stores the message empty first),
 * - a signing secret, which svc sends once and never stores.
 */
export function withWhatIsShown(shown: PanelMessage[], saved: PanelMessage[]): PanelMessage[] {
  const blocksShown = new Map(shown.map((m) => [m.id, m.blocks]));
  return saved.map((m) => {
    const live = blocksShown.get(m.id);
    if (!live) return m;
    if (m.blocks.length === 0) return { ...m, blocks: live };
    if (!live.some((b) => b.kind === 'trigger-secret')) return m;
    return { ...m, blocks: m.blocks.map((b) => (b.kind === 'trigger-secret-delivered' ? (live.find(isSecretOf(b.vertexId)) ?? b) : b)) };
  });
}
