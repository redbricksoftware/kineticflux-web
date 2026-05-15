import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssistantPanel } from '../index';
import { useAssistantStore } from '@/stores/assistantStore';

// Mock the assist API to avoid real HTTP. fetchConversation is hit by
// useAssistConversation (via PanelShell/FullscreenShell) on mount.
vi.mock('@/api/assist', () => ({
  fetchConversation: vi.fn().mockResolvedValue({
    id: 'c-1',
    organizationId: 'org-1',
    flowId: 'flow-1',
    createdByUserId: 'u-1',
    greeted: false,
    archived: false,
    createdAt: '',
    updatedAt: '',
    messages: [],
  }),
  postReset: vi.fn().mockResolvedValue({ id: 'c-1', messages: [] }),
  postGreet: vi.fn().mockResolvedValue({
    id: 'm-greet',
    conversationId: 'c-1',
    organizationId: 'org-1',
    role: 'ASSISTANT',
    blocks: [{ kind: 'text', text: 'Hi!' }],
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: '',
  }),
}));

// useActiveOrgId is hard to wire via auth-store state in jsdom (jwt decode +
// pathname matching). The test cares about layout-mode-driven rendering, not
// about org resolution — so stub the hook directly.
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'org-1',
}));

// Stub the SSE hook — its consume() calls fetchEventSource which would error
// in tests. We don't exercise it from this file.
vi.mock('../hooks/useAssistStream', () => ({
  useAssistStream: () => ({ sendUserText: vi.fn(), submitForm: vi.fn() }),
}));

// Stub the PipelinePane — it opens xyflow + SSE which is exercised by its
// own unit tests. Here we only care that the fullscreen shell renders it.
vi.mock('../PipelinePane/PipelinePane', () => ({
  PipelinePane: () => <div data-testid="pipeline-pane-mock">pipeline pane</div>,
}));

function renderPanel() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={['/flows/flow-1']}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route path="/flows/:id" element={<AssistantPanel />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('AssistantPanel', () => {
  beforeEach(() => {
    useAssistantStore.setState({
      flowId: 'flow-1',
      layoutMode: 'closed',
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
    });
  });

  it('renders nothing when layoutMode is closed', () => {
    const { container } = renderPanel();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the panel shell when layoutMode is panel', async () => {
    useAssistantStore.setState({ layoutMode: 'panel' });
    renderPanel();
    expect(await screen.findByText(/^Assist$/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/ask assist/i)).toBeInTheDocument();
  });

  it('renders the fullscreen shell with the pipeline pane when layoutMode is fullscreen', async () => {
    useAssistantStore.setState({ layoutMode: 'fullscreen' });
    renderPanel();
    expect(await screen.findByTestId('pipeline-pane-mock')).toBeInTheDocument();
  });
});
