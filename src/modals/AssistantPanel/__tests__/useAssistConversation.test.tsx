import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAssistConversation } from '../hooks/useAssistConversation';
import { useAssistantStore } from '@/stores/assistantStore';
import { AssistMessageRoleENUM, type AssistMessageDTO } from '@/api/assist/types';

/**
 * BUG-QA-1 / A2 regression suite. The mount-time GET used to overwrite the
 * store's messages unconditionally; svc auto-creates an EMPTY conversation, so
 * a turn that raced the GET had its locally-appended message wiped and the
 * panel went blank.
 */

const { mockFetchConversation } = vi.hoisted(() => ({ mockFetchConversation: vi.fn() }));
vi.mock('../../../api/assist', () => ({
  fetchConversation: (orgId: string, flowId: string) => mockFetchConversation(orgId, flowId),
}));

function makeMessage(id: string, text: string): AssistMessageDTO {
  return {
    id,
    conversationId: '',
    organizationId: '',
    role: AssistMessageRoleENUM.USER,
    blocks: [{ kind: 'text', text }],
    inputTokens: null,
    outputTokens: null,
    cacheCreationTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: new Date().toISOString(),
  };
}

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function renderConversation() {
  return renderHook(() => useAssistConversation('org-1', 'flow-1'), { wrapper });
}

describe('useAssistConversation guards (BUG-QA-1 / A2)', () => {
  beforeEach(() => {
    mockFetchConversation.mockReset();
    useAssistantStore.setState({
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
    });
  });

  it('applies settled server data when the store has nothing local', async () => {
    const server = [makeMessage('m-1', 'hello'), makeMessage('m-2', 'world')];
    mockFetchConversation.mockResolvedValue({ id: 'conv-1', messages: server });

    const { result } = renderConversation();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await waitFor(() => expect(useAssistantStore.getState().conversationId).toBe('conv-1'));
    expect(useAssistantStore.getState().messages).toHaveLength(2);
  });

  it('does NOT wipe a locally-appended message when the server returns an empty conversation', async () => {
    // The exact BUG-QA-1 shape: the seed turn appended its user message before
    // the mount-time GET resolved, and svc had auto-created an empty row.
    useAssistantStore.setState({ messages: [makeMessage('local-1', 'Build a CSV to SFTP flow')] });
    mockFetchConversation.mockResolvedValue({ id: 'conv-1', messages: [] });

    const { result } = renderConversation();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(useAssistantStore.getState().messages).toHaveLength(1);
    expect(useAssistantStore.getState().messages[0]?.id).toBe('local-1');
  });

  it('does NOT apply server data while a stream is in flight', async () => {
    useAssistantStore.setState({
      messages: [makeMessage('local-1', 'in flight')],
      streaming: { messageId: 'local-1', pendingFormCallId: null },
    });
    // Server is AHEAD in count, so only the streaming guard can save this one.
    mockFetchConversation.mockResolvedValue({
      id: 'conv-1',
      messages: [makeMessage('s-1', 'a'), makeMessage('s-2', 'b')],
    });

    const { result } = renderConversation();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(useAssistantStore.getState().messages).toHaveLength(1);
    expect(useAssistantStore.getState().conversationId).toBeNull();
  });

  it('does NOT shrink the same conversation when a lagging fetch returns fewer messages', async () => {
    useAssistantStore.setState({
      conversationId: 'conv-1',
      messages: [makeMessage('m-1', 'a'), makeMessage('m-2', 'b'), makeMessage('m-3', 'c')],
    });
    mockFetchConversation.mockResolvedValue({
      id: 'conv-1',
      messages: [makeMessage('m-1', 'a')],
    });

    const { result } = renderConversation();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(useAssistantStore.getState().messages).toHaveLength(3);
  });

  it('still adopts a DIFFERENT conversation even when it has fewer messages', async () => {
    useAssistantStore.setState({
      conversationId: 'conv-old',
      messages: [makeMessage('m-1', 'a'), makeMessage('m-2', 'b')],
    });
    mockFetchConversation.mockResolvedValue({
      id: 'conv-new',
      messages: [makeMessage('n-1', 'fresh')],
    });

    const { result } = renderConversation();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await waitFor(() => expect(useAssistantStore.getState().conversationId).toBe('conv-new'));
    expect(useAssistantStore.getState().messages).toHaveLength(1);
  });
});
