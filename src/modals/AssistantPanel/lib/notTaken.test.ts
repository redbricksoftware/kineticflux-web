import { expect, it, vi } from 'vitest';
import { AssistMessageRoleENUM, type PanelMessage } from '@/api/assist/types';
import { takeBack } from './notTaken';

it('of two equal messages only the last is taken back (web-911-07)', () => {
  const said = (id: string, role: AssistMessageRoleENUM) => ({ id, role, blocks: [{ kind: 'text', text: 'again' }] }) as unknown as PanelMessage;
  const messages = [said('1', AssistMessageRoleENUM.USER), said('2', AssistMessageRoleENUM.ASSISTANT), said('3', AssistMessageRoleENUM.USER), said('4', AssistMessageRoleENUM.ASSISTANT)];
  const setState = vi.fn<(part: { messages: PanelMessage[] }) => void>();
  const setComposerDraft = vi.fn();
  takeBack('again', { getState: () => ({ messages, composerDraft: 'typed since', setComposerDraft }), setState });
  expect(setState.mock.lastCall![0].messages.map((m) => m.id)).toEqual(['1', '2', '4']);
  expect(setComposerDraft).toHaveBeenCalledWith('again\n\ntyped since');
});
