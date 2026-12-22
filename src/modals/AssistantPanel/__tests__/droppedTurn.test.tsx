/** What happens to a turn when its connection drops, with the real SSE library (web-026-01, web-051-02). */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAssistStream } from '../hooks/useAssistStream';
import { useOrgAssistStream } from '@/pages/OrgAssist/useOrgAssistStream';
import { useAssistantStore } from '@/stores/assistantStore';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { useAuthStore } from '@/auth/authStore';
import { fetchConversation } from '@/api/assist';
import { fetchOrgConversationById } from '@/api/orgAssist';
import { AssistMessageRoleENUM, type AssistConversationDTO, type PanelMessage } from '@/api/assist/types';

vi.mock('@/api/assist', async (original) => ({ ...(await original<object>()), fetchConversation: vi.fn() }));
vi.mock('@/api/orgAssist', async (original) => ({ ...(await original<object>()), fetchOrgConversationById: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
/** One frame, then the connection drops. */
const dropsAfter = (event: string, data: object) => {
  let sent = false;
  return new Response(
    new ReadableStream({
      pull(c) {
        if (sent) c.error(new TypeError('network error'));
        else c.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        sent = true;
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
};
const saved = { id: 'conv-1', messages: [{ id: 'saved', role: AssistMessageRoleENUM.ASSISTANT, blocks: [{ kind: 'text', text: 'Run started' }] }] } as unknown as AssistConversationDTO;
const kinds = (messages: PanelMessage[]) => messages.flatMap((m) => m.blocks.map((b) => (b.kind === 'error' ? b.code : b.kind === 'text' ? b.text : b.kind)));
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  useAssistantStore.setState({ flowId: 'f', conversationId: null, messages: [], streaming: null });
  useOrgAssistStore.getState().resetConversation();
  useAuthStore.setState({ accessToken: 't' });
  vi.mocked(fetchConversation).mockResolvedValue(saved);
  vi.mocked(fetchOrgConversationById).mockResolvedValue(saved);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([
  { surface: 'flow', useStream: () => useAssistStream('o', 'f'), store: () => useAssistantStore.getState() },
  { surface: 'org', useStream: () => useOrgAssistStream('o'), store: () => useOrgAssistStore.getState() },
])('$surface assistant', ({ surface, useStream, store }) => {
  it.each([
    ['drops in the middle of the answer', () => Promise.resolve(dropsAfter('conversation-meta', { messageId: '', conversationId: 'conv-1' }))],
    ['drops before the answer', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['ends in a gateway error', () => Promise.resolve(new Response('', { status: 502 }))],
  ])('sends a turn once when the connection %s', async (_name, answer) => {
    fetchMock.mockImplementation(answer);
    store().setStreaming(null);
    if (surface === 'org') useOrgAssistStore.setState({ conversationId: 'conv-1' });
    const { result } = renderHook(useStream, { wrapper });
    await act(async () => {
      const sent = result.current.submitForm('call', { __confirmation: true, confirmed: true }).catch((e: Error) => e);
      await vi.advanceTimersByTimeAsync(1);
      expect(store().streaming).toBeNull();
      expect(kinds(store().messages)).toEqual(['connection_lost']);
      expect(await sent).toBeInstanceOf(Error);
    });
    // Then the conversation as svc saved it: the action may have been done.
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(kinds(store().messages)).toEqual(['Run started', 'connection_lost']);
  });

  it('still sends it again after an expired access token was renewed', async () => {
    useAuthStore.setState({ refreshAccessToken: () => Promise.resolve('new') });
    fetchMock.mockResolvedValueOnce(new Response('', { status: 401 })).mockResolvedValue(
      new Response('event: done\ndata: {"messageId":"m"}\n\n', { headers: { 'content-type': 'text/event-stream' } }),
    );
    const { result } = renderHook(useStream, { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(kinds(store().messages)).toEqual(['hello']);
  });
});

it('a turn of one flow stops, and writes nothing more, when another flow is opened (web-026-02)', async () => {
  let push!: (frame: string) => void;
  let signal!: AbortSignal;
  fetchMock.mockImplementation((_url, init) => {
    signal = init!.signal!;
    return Promise.resolve(new Response(new ReadableStream({ start: (c) => void (push = (f) => c.enqueue(new TextEncoder().encode(f))) }), { headers: { 'content-type': 'text/event-stream' } }));
  });
  const { result, rerender } = renderHook(({ flow }) => useAssistStream('o', flow), { wrapper, initialProps: { flow: 'f' } });
  await act(async () => {
    void result.current.sendUserText('hello');
    await vi.advanceTimersByTimeAsync(1);
  });
  await act(async () => {
    useAssistantStore.getState().setActiveFlow('g');
    useAssistantStore.getState().setStreaming({ messageId: 'of g', pendingFormCallId: null });
    await Promise.resolve();
  });
  rerender({ flow: 'g' });
  await act(async () => {
    push('event: flow-snapshot\ndata: {"messageId":"m","graph":{"vertices":[],"edges":[]}}\n\n');
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(signal.aborted).toBe(true);
  expect(useAssistantStore.getState()).toMatchObject({ latestFlowSnapshot: null, messages: [], streaming: { messageId: 'of g' } });
});
