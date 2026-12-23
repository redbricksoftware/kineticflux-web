/**
 * Coverage for the SUGGEST_PRO_SERVICE_QUOTE branch of ConversationThread:
 * the grouping fork that lifts the tool-result out of the collapsed tool-group
 * and into a CTA card, and the card → modal → navigate('/quotes/:id') wiring.
 *
 * Unlike conversation-thread.test.tsx this file does NOT mock ErrorBlock, so
 * the failed-dispatch path can be asserted on its real copy.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConversationThread } from '../conversation-thread';
import { useAssistantStore } from '../../../stores/assistantStore';
import { flowQueryKey } from '../../../api/flows/useFlow';
import { proServiceQuotesApi } from '../../../api/proServiceQuotes';
import { AssistMessageRoleENUM, AssistToolNameENUM } from '../../../api/assist/types';
import type { PanelBlock } from '../../../api/assist/types';

const mockNavigate = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return { ...actual, useNavigate: () => mockNavigate };
});

// Undo is a separate concern here; keep it off so no extra network/UI appears.
vi.mock('../hooks/useAssistUndo', () => ({
  useAssistUndo: vi.fn(() => ({
    available: false,
    messageId: undefined,
    preGraph: undefined,
    currentGraph: undefined,
    performUndo: vi.fn(),
    isUndoing: false,
  })),
}));

vi.mock('../../../api/proServiceQuotes', () => ({
  proServiceQuotesApi: { preview: vi.fn(), submit: vi.fn() },
}));

const previewMock = proServiceQuotesApi.preview as ReturnType<typeof vi.fn>;
const submitMock = proServiceQuotesApi.submit as ReturnType<typeof vi.fn>;

const PREVIEW = {
  minutesLow: 30,
  minutesHigh: 60,
  rateLowPerHour: null,
  rateHighPerHour: null,
  costLow: null,
  costHigh: null,
  headlineSummary: 'auto headline',
  narrative: 'auto narrative',
  conversationSummary: null,
  componentBreakdown: [],
};

function makeMessage(id: string, blocks: PanelBlock[]) {
  return {
    id,
    conversationId: 'c-1',
    organizationId: 'org-1',
    role: AssistMessageRoleENUM.ASSISTANT,
    blocks,
    inputTokens: null,
    outputTokens: null,
    cacheCreationTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: '2026-05-04T00:00:00.000Z',
  };
}

function renderThread() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(flowQueryKey('org-1', 'flow-1'), { flowId: 'flow-1', draftVersionId: 'v1', publishedVersionId: null });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <ConversationThread orgId="org-1" flowId="flow-1" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** call + result for the pro-quote tool, with an overridable result block. */
function proQuoteBlocks(result: Partial<Extract<PanelBlock, { kind: 'tool-result' }>>): PanelBlock[] {
  return [
    {
      kind: 'tool-call',
      callId: 'q1',
      toolName: AssistToolNameENUM.SUGGEST_PRO_SERVICE_QUOTE,
      args: {},
    },
    { kind: 'tool-result', callId: 'q1', result: null, ...result },
  ];
}

beforeEach(() => {
  vi.clearAllMocks();
  previewMock.mockResolvedValue(PREVIEW);
  useAssistantStore.setState({
    conversationId: 'c-1',
    messages: [],
    streaming: null,
    layoutMode: 'panel',
    totalCostUsd: 0,
  });
});

describe('ConversationThread — pro-service-quote suggestion', () => {
  it('renders the suggestion card with the reason instead of burying it in a tool-group', () => {
    useAssistantStore.setState({
      messages: [
        makeMessage('m-1', proQuoteBlocks({ result: { reason: 'This flow spans four vendors.' } })),
      ],
    });
    const { container } = renderThread();

    expect(screen.getByText('Need a hand?')).toBeInTheDocument();
    expect(screen.getByText('This flow spans four vendors.')).toBeInTheDocument();
    // The pro-quote call is lifted out — no collapsed tool-group is rendered.
    expect(container.querySelector('[data-testid="assist-tool-group"]')).toBeNull();
  });

  it('opens the request modal and navigates to the created quote on submit', async () => {
    submitMock.mockResolvedValue({ id: 'q-77' });
    useAssistantStore.setState({
      messages: [makeMessage('m-1', proQuoteBlocks({ result: { reason: 'Complex mapping.' } }))],
    });
    renderThread();

    await userEvent.click(screen.getByRole('button', { name: 'Request quote' }));

    // Modal opened and pre-filled from the preview.
    expect(await screen.findByDisplayValue('auto headline')).toBeInTheDocument();
    await waitFor(() => expect(previewMock).toHaveBeenCalledWith('org-1', 'flow-1'));

    await userEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/quotes/q-77'));
    // onSubmitted also closes the modal.
    await waitFor(() => expect(screen.queryByDisplayValue('auto headline')).toBeNull());
  });

  it('renders the error path — not an empty card — when the dispatch failed', () => {
    useAssistantStore.setState({
      messages: [
        makeMessage(
          'm-1',
          proQuoteBlocks({
            isError: true,
            result: { error: { code: 'tool_permission_denied', message: 'PS_QUOTE_CREATE needed' } },
          }),
        ),
      ],
    });
    renderThread();

    expect(screen.queryByText('Need a hand?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Request quote' })).toBeNull();
    expect(screen.getByText("You don't have permission to do that.")).toBeInTheDocument();
    expect(screen.getByText(/PS_QUOTE_CREATE needed/)).toBeInTheDocument();
  });

  it('falls back to translated copy when the result carries no string reason', () => {
    useAssistantStore.setState({
      messages: [makeMessage('m-1', proQuoteBlocks({ result: { reason: { detail: 'nested' } } }))],
    });
    renderThread();

    expect(screen.queryByText(/\[object Object\]/)).toBeNull();
    expect(
      screen.getByText('Assist thinks our professional services team could help with this flow.'),
    ).toBeInTheDocument();
  });
});
