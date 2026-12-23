/** What happens to a turn when its connection drops, with the real SSE library (web-026-01, web-051-02). */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { turnBeingSaved } from '../hooks/assistStreamRegistry';
import { useAssistStream } from '../hooks/useAssistStream';
import { useOrgAssistStream } from '@/pages/OrgAssist/useOrgAssistStream';
import { useAssistantStore } from '@/stores/assistantStore';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { useAuthStore } from '@/auth/authStore';
import { fetchConversation } from '@/api/assist';
import { getFlow } from '@/api/flows';
import { fetchOrgConversationById, fetchOrgConversations } from '@/api/orgAssist';
import { AssistMessageRoleENUM, type AssistConversationDTO, type PanelMessage } from '@/api/assist/types';

vi.mock('@/api/assist', async (original) => ({ ...(await original<object>()), fetchConversation: vi.fn() }));
vi.mock('@/api/flows', () => ({ getFlow: vi.fn() }));
vi.mock('@/api/orgAssist', async (original) => ({ ...(await original<object>()), fetchOrgConversationById: vi.fn(), fetchOrgConversations: vi.fn() }));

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
  vi.mocked(fetchConversation).mockReset().mockResolvedValue(saved);
  vi.mocked(fetchOrgConversationById).mockReset().mockResolvedValue(saved);
  vi.mocked(fetchOrgConversations).mockResolvedValue({ items: [], nextCursor: null });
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

  // svc never got the message, and the connection is back when the conversation is loaded (web-907-04).
  it('gives the text of a message that svc never got back to the input field', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    if (surface === 'org') useOrgAssistStore.setState({ conversationId: 'conv-1' });
    const { result } = renderHook(useStream, { wrapper });
    store().setComposerDraft('');
    await act(async () => {
      void result.current.sendUserText('a long question');
      await vi.advanceTimersByTimeAsync(1);
      store().setComposerDraft('and more');
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(kinds(store().messages)).toEqual(['Run started', 'message_not_received']);
    expect(store().composerDraft).toBe('a long question\n\nand more');
  });

  it('but not of one that svc has, or of the same words sent before', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    if (surface === 'org') useOrgAssistStore.setState({ conversationId: 'conv-1' });
    const asked = { ...saved.messages[0]!, id: 'q', role: AssistMessageRoleENUM.USER, blocks: [{ kind: 'text' as const, text: 'go on' }] };
    vi.mocked(surface === 'org' ? fetchOrgConversationById : fetchConversation)
      .mockResolvedValueOnce({ ...saved, messages: [asked] })
      .mockResolvedValueOnce({ ...saved, messages: [asked] });
    const { result } = renderHook(useStream, { wrapper });
    store().setComposerDraft('');
    const send = () => act(async () => {
      void result.current.sendUserText('go on');
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await send();
    expect(kinds(store().messages)).toEqual(['go on', 'connection_lost']);
    expect(store().composerDraft).toBe('');
    await send();
    expect(kinds(store().messages)).toEqual(['go on', 'message_not_received']);
    expect(store().composerDraft).toBe('go on');
  });

  const refuses = (code: string, messageId = '') =>
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(`event: error\ndata: ${JSON.stringify({ messageId, code, message: 'why' })}\n\n`, { headers: { 'content-type': 'text/event-stream' } })),
    );

  // svc stores nothing in these cases, so what was sent can and has to be sent again.
  it.each(['turn_in_progress', 'assist_disabled', 'assist_org_not_configured', 'assist_platform_not_configured', 'BUDGET_EXCEEDED', 'BUDGET_CHECK_UNAVAILABLE'])(
    'gives back what svc did not take: %s',
    async (code) => {
      refuses(code);
      const { result } = renderHook(useStream, { wrapper });
      store().setComposerDraft('');
      await act(async () => {
        void result.current.sendUserText('a long question');
        store().setComposerDraft('and more');
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(kinds(store().messages)).toEqual([code]);
      expect(store()).toMatchObject({ composerDraft: 'a long question\n\nand more', streaming: null });
      // Whoever answered a form or a confirmation gets its buttons back.
      await act(async () => expect(await result.current.submitForm('call', { __confirmation: true, confirmed: true }).catch((e: Error) => e)).toBeInstanceOf(Error));
      expect(store().composerDraft).toBe('a long question\n\nand more');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ['credits ran out in the middle of the turn', 'BUDGET_EXCEEDED', 'answer-1'],
    ['a newer message took over', 'turn_taken_over', ''],
  ])('but keeps the message that svc has when %s', async (_name, code, messageId) => {
    refuses(code, messageId);
    const { result } = renderHook(useStream, { wrapper });
    store().setComposerDraft('');
    await act(async () => {
      void result.current.sendUserText('a long question');
      await vi.advanceTimersByTimeAsync(10_000);
      await result.current.submitForm('call', { __confirmation: true, confirmed: true });
    });
    expect(kinds(store().messages)).toEqual(['a long question', code, code]);
    expect(store().composerDraft).toBe('');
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

// svc made the conversation, but the frame that names it was lost (web-051-02).
describe('a new chat of the organization whose connection drops before its first frame', () => {
  const summary = (id: string) => ({ id, title: null, updatedAt: '2026-12-22T00:00:00Z' });
  const chat = (id: string, text: string) => ({ id, messages: [{ id: `${id}-1`, role: AssistMessageRoleENUM.USER, blocks: [{ kind: 'text', text }] }] }) as unknown as AssistConversationDTO;
  const start = (listed: string[]) => {
    const qc = new QueryClient();
    qc.setQueryData(['org-assist-conversations', 'o'], { pages: [{ items: [summary('old')], nextCursor: null }], pageParams: [undefined] });
    vi.mocked(fetchOrgConversations).mockResolvedValue({ items: listed.map(summary), nextCursor: null });
    vi.mocked(fetchOrgConversationById).mockImplementation((_org, id) => Promise.resolve(chat(id, id === 'elsewhere' ? 'other' : 'hello')));
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    return renderHook(() => useOrgAssistStream('o'), { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> }).result;
  };
  const sentTo = (call: number) => (JSON.parse(fetchMock.mock.calls[call]![1]!.body as string) as { conversationId?: string }).conversationId;

  it('goes on in the conversation that svc made for it', async () => {
    const result = start(['elsewhere', 'new', 'old']);
    await act(async () => {
      void result.current.sendUserText('hello');
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(useOrgAssistStore.getState().conversationId).toBe('new');
    expect(kinds(useOrgAssistStore.getState().messages)).toEqual(['hello', 'connection_lost']);
  });

  it('also when the next message is sent before that is known', async () => {
    const result = start(['new', 'old']);
    await act(async () => {
      void result.current.sendUserText('hello');
      await vi.advanceTimersByTimeAsync(500);
      void result.current.sendUserText('are you there?');
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentTo(1)).toBe('new');
  });

  it('but never in one that was there before, or was started elsewhere', async () => {
    const result = start(['elsewhere', 'old']);
    await act(async () => {
      void result.current.sendUserText('hello');
      await vi.advanceTimersByTimeAsync(10_000);
      void result.current.sendUserText('again');
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(sentTo(1)).toBeUndefined();
    expect(kinds(useOrgAssistStore.getState().messages)).toEqual(['hello', 'connection_lost', 'again', 'connection_lost']);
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

it('the canvas goes back to what is saved when a newer message took over', async () => {
  const graph = (id: string) => ({ nodes: [{ id }], edges: [] });
  vi.mocked(getFlow).mockResolvedValue({ draftVersion: { data: graph('saved') } } as unknown as Awaited<ReturnType<typeof getFlow>>);
  const frames = [
    ['flow-snapshot', { messageId: 'm', graph: graph('unsaved') }],
    ['error', { messageId: '', code: 'turn_taken_over', message: 'why' }],
  ];
  fetchMock.mockResolvedValue(new Response(frames.map(([event, data]) => `event: ${event as string}\ndata: ${JSON.stringify(data)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } }));
  const { result } = renderHook(() => useAssistStream('o', 'f'), { wrapper });
  await act(async () => {
    void result.current.sendUserText('hello');
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(useAssistantStore.getState().latestFlowSnapshot).toEqual(graph('saved'));
});

describe('a turn that svc ends with an error', () => {
  const prompt = ['form-prompt', { messageId: 'm', callId: 'c', form: { fields: [] } }] as const;
  const changed = (what: string) => ['error', { messageId: 'm', code: 'flow_changed_meanwhile', message: what }] as const;
  const usage = ['usage', { messageId: 'm', inputTokens: 1, outputTokens: 1, cacheCreationTokens: 0, cacheReadTokens: 0, costUsd: null, modelId: 'x' }] as const;
  const done = ['done', { messageId: 'm' }] as const;
  const graph = (id: string) => ({ nodes: [{ id }], edges: [] });

  async function answerWith(...frames: (readonly [string, object])[]) {
    fetchMock.mockResolvedValue(new Response(frames.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } }));
    const { result } = renderHook(() => useAssistStream('o', 'f'), { wrapper });
    await act(async () => {
      void result.current.sendUserText('hello');
      await vi.advanceTimersByTimeAsync(10_000);
    });
    const { messages, streaming, latestFlowSnapshot } = useAssistantStore.getState();
    return { shown: kinds(messages).slice(1), streaming, latestFlowSnapshot };
  }

  // svc-939-01: usage, error, and no `done`. An older svc sends one.
  it.each([['without', []], ['with', [done]]])('is over %s a `done`, also after a form', async (_name, end) => {
    const failure = ['error', { messageId: 'm', code: 'assist_failed', message: 'why' }] as const;
    expect(await answerWith(prompt, usage, failure, ...end)).toMatchObject({ shown: ['form-prompt', 'assist_failed'], streaming: null });
  });

  it('shows the flow that the person saved meanwhile, and says once what was not saved (svc-947-01)', async () => {
    vi.mocked(getFlow).mockResolvedValue({ draftVersion: { data: graph('of the person') } } as unknown as Awaited<ReturnType<typeof getFlow>>);
    const { shown, streaming, latestFlowSnapshot } = await answerWith(changed('first'), ['flow-snapshot', { messageId: 'm', graph: graph('unsaved') }], changed('all'), usage, done);
    expect(shown).toEqual(['flow_changed_meanwhile']);
    expect(useAssistantStore.getState().messages.at(-1)!.blocks).toMatchObject([{ message: 'all' }]);
    expect(streaming).toBeNull();
    expect(latestFlowSnapshot).toEqual(graph('of the person'));
  });

  it('a form still waits for its answer when only the flow was not saved', async () => {
    vi.mocked(getFlow).mockResolvedValue({ draftVersion: { data: graph('of the person') } } as unknown as Awaited<ReturnType<typeof getFlow>>);
    const { streaming, latestFlowSnapshot } = await answerWith(['flow-snapshot', { messageId: 'm', graph: graph('unsaved') }], prompt, changed('all'), usage, done);
    expect(streaming).toMatchObject({ pendingFormCallId: 'c' });
    expect(latestFlowSnapshot).toEqual(graph('of the person'));
  });
});

// svc ends an interrupted turn, and saves what it did, after the browser has left it (web-912-01, web-912-02).
describe('a turn that is interrupted after a step was added', () => {
  const graph = (id: string) => ({ nodes: [{ id }], edges: [] });
  const answer = (...blocks: object[]) => ({ id: 'a', role: AssistMessageRoleENUM.ASSISTANT, blocks });
  const text = { kind: 'text', text: 'I will add' };
  const conversation = (...messages: object[]) => ({ id: 'conv-1', messages }) as unknown as AssistConversationDTO;
  const question = { id: 'q', role: AssistMessageRoleENUM.USER, blocks: [{ kind: 'text', text: 'add a step' }] };
  const FRAMES = [
    ['text-delta', { messageId: 'a', delta: 'I will add' }],
    ['tool-call', { messageId: 'a', callId: 'c', toolName: 'add_node', args: {} }],
  ] as const;

  /** Sends a message, and hands over what ends the turn. */
  const begin = (useStream: () => ReturnType<typeof useAssistStream>, frames: readonly (readonly [string, object])[] = FRAMES) => {
    let drop!: () => void;
    fetchMock.mockImplementation((_url, init) =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(c) {
              for (const [event, data] of frames) c.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
              drop = () => c.error(new TypeError('network error'));
              init!.signal!.addEventListener('abort', () => c.error(init!.signal!.reason));
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        ),
      ),
    );
    const { result } = renderHook(useStream, { wrapper });
    void result.current.sendUserText('add a step');
    return { send: () => void result.current.sendUserText('something else'), stop: () => result.current.abort(), drop: () => drop() };
  };
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.mocked(getFlow).mockReset().mockResolvedValue({ draftVersion: { data: graph('saved') } } as unknown as Awaited<ReturnType<typeof getFlow>>);
    useAssistantStore.setState({ latestFlowSnapshot: null });
  });

  it.each(['stop', 'drop'] as const)('%s: the flow is loaded when svc has saved the turn, not before', async (end) => {
    vi.mocked(fetchConversation).mockResolvedValue(conversation(question, answer()));
    const turn = begin(() => useAssistStream('o', 'f'));
    await pass(1);
    act(() => turn[end]());
    await pass(7500);
    expect(vi.mocked(fetchConversation).mock.calls.length).toBeGreaterThan(1);
    expect(getFlow).not.toHaveBeenCalled();
    expect(turnBeingSaved('o::f')).toBeDefined();
    expect(kinds(useAssistantStore.getState().messages)).toEqual(['add a step', 'I will add', 'tool-call', ...(end === 'drop' ? ['connection_lost'] : [])]);

    vi.mocked(fetchConversation).mockResolvedValue(conversation(question, answer(text, { kind: 'text', text: 'and did it' })));
    await pass(16_000);
    expect(useAssistantStore.getState().latestFlowSnapshot).toEqual(graph('saved'));
    expect(turnBeingSaved('o::f')).toBeUndefined();
    expect(kinds(useAssistantStore.getState().messages)).toEqual(['add a step', 'I will add', 'and did it', ...(end === 'drop' ? ['connection_lost'] : [])]);
    // And then it is over.
    const asked = vi.mocked(fetchConversation).mock.calls.length;
    await pass(60_000);
    expect(fetchConversation).toHaveBeenCalledTimes(asked);
  });

  it('nothing is loaded over a newer turn', async () => {
    const turn = begin(() => useAssistStream('o', 'f'));
    await pass(1);
    act(() => {
      turn.stop();
      turn.send();
    });
    await pass(60_000);
    expect(fetchConversation).not.toHaveBeenCalled();
    expect(getFlow).not.toHaveBeenCalled();
  });

  it('the flow is left alone when no tool had started', async () => {
    vi.mocked(fetchConversation).mockResolvedValue(conversation(question, answer(text)));
    const turn = begin(() => useAssistStream('o', 'f'), FRAMES.slice(0, 1));
    await pass(1);
    act(() => turn.stop());
    expect(turnBeingSaved('o::f')).toBeUndefined();
    await pass(60_000);
    expect(fetchConversation).toHaveBeenCalledTimes(1);
    expect(getFlow).not.toHaveBeenCalled();
  });

  it('the assistant of the organization shows the answer that svc has saved', async () => {
    useOrgAssistStore.setState({ conversationId: 'conv-1' });
    vi.mocked(fetchOrgConversationById).mockResolvedValue(conversation(question, answer()));
    const turn = begin(() => useOrgAssistStream('o'));
    await pass(1);
    act(() => turn.stop());
    await pass(4000);
    expect(kinds(useOrgAssistStore.getState().messages)).toEqual(['add a step', 'I will add', 'tool-call']);
    vi.mocked(fetchOrgConversationById).mockResolvedValue(conversation(question, answer(text, { kind: 'text', text: 'and did it' })));
    await pass(16_000);
    expect(kinds(useOrgAssistStore.getState().messages)).toEqual(['add a step', 'I will add', 'and did it']);
  });
});

it.each([
  ['flow', useAssistantStore],
  ['org', useOrgAssistStore],
] as const)('what only the screen has survives a reload of the conversation: %s (web-025-03, web-025-04)', (_name, store) => {
  const message = (id: string, ...blocks: object[]) => ({ id, role: AssistMessageRoleENUM.ASSISTANT, blocks }) as unknown as PanelMessage;
  const secret = { kind: 'trigger-secret', vertexId: 'v1', componentId: 'c', signingSecret: 'shown once' };
  const delivered = (vertexId: string) => ({ kind: 'trigger-secret-delivered', vertexId, componentId: 'c' });
  store.getState().setConversation('conv-1', [message('m1', secret), message('m2', { kind: 'text', text: 'so far' })]);
  store.getState().setConversation('conv-1', [message('m1', delivered('v1'), delivered('v2')), message('m2'), message('m3')]);
  expect(store.getState().messages).toEqual([message('m1', secret, delivered('v2')), message('m2', { kind: 'text', text: 'so far' }), message('m3')]);
});
