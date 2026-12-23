import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import { VertexInspectorDrawer } from './VertexInspectorDrawer';
import { PipelineRunContext, type PipelineRunContextValue } from './PipelineRunContext';
import { useAssistantStore } from '@/stores/assistantStore';
import type { VertexStatus } from '@/lib/runStatus';

const mockManifest: ComponentManifestDTO = {
  componentId: 'http-call',
  vendor: 'core',
  name: 'http-call',
  displayName: 'HTTP Call',
  description: 'Make an HTTP request.',
  icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [],
  outputs: [],
  assistEnabled: false,
};

vi.mock('@/hooks/useTranslatedManifests', () => ({
  useTranslatedManifest: () => mockManifest,
  useTranslatedManifests: () => new Map([[mockManifest.componentId, mockManifest]]),
}));

vi.mock('@/api/flows/useFlow', () => ({
  useFlow: () => ({
    data: {
      draftVersion: {
        data: {
          nodes: [
            {
              id: 'v-1',
              data: { componentId: 'http-call', url: 'https://example.com', apiKey: 'k-123' },
              position: { x: 0, y: 0 },
            },
          ],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
      },
    },
  }),
}));

vi.mock('@/api/runs/useVertexOutput', () => ({
  useVertexOutput: ({ enabled }: { enabled: boolean }) => ({ isLoading: false, isError: false, data: enabled ? { output: { total: 3 } } : undefined }),
}));

function makeCtx(
  status: VertexStatus | undefined,
  over: Partial<PipelineRunContextValue> = {},
): PipelineRunContextValue {
  return {
    testRunId: 'run-1',
    runStatus: 'running',
    isInFlight: false,
    vertexStatus: status ? new Map([['v-1', status]]) : new Map(),
    vertexError: new Map(),
    vertexDurationMs: new Map(),
    kickOff: async () => 'run-1',
    ...over,
  };
}

function renderDrawer(
  status: VertexStatus | undefined,
  ctxOverrides: Partial<PipelineRunContextValue> = {},
  onClose = vi.fn(),
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    onClose,
    ...render(
      <QueryClientProvider client={qc}>
        <PipelineRunContext.Provider value={makeCtx(status, ctxOverrides)}>
          <VertexInspectorDrawer
            orgId="org-1"
            flowId="flow-1"
            vertexId="v-1"
            onClose={onClose}
          />
        </PipelineRunContext.Provider>
      </QueryClientProvider>,
    ),
  };
}

describe('VertexInspectorDrawer', () => {
  beforeEach(() => {
    useAssistantStore.setState({
      composerDraft: '',
      testRunId: 'run-1',
    });
  });

  it('has the output of a step only once the run is over (web-046-03)', async () => {
    const { unmount } = renderDrawer('built');
    await userEvent.click(screen.getByRole('tab', { name: /output/i }));
    expect(screen.getByText(/once the step has succeeded and the run has finished/)).toBeInTheDocument();
    unmount();
    renderDrawer('built', { runStatus: 'succeeded' });
    await userEvent.click(screen.getByRole('tab', { name: /output/i }));
    expect(screen.getByText(/total/)).toBeInTheDocument();
  });

  it('renders the vertex display name in the header', () => {
    renderDrawer('built');
    expect(screen.getByText('HTTP Call')).toBeInTheDocument();
  });

  it('does NOT show the Error tab when the vertex is built', () => {
    renderDrawer('built');
    expect(screen.queryByRole('tab', { name: /^error$/i })).not.toBeInTheDocument();
  });

  it('shows the Error tab when the vertex failed and the Ask Assist button', () => {
    renderDrawer(
      'failed',
      { vertexError: new Map([['v-1', { errorType: 'HTTPError', code: null, message: 'connect ECONNREFUSED', retryable: false, userMessage: null }]]) },
    );
    expect(screen.getByRole('tab', { name: /error/i })).toBeInTheDocument();
    expect(screen.getByTestId('ask-assist-to-fix')).toBeInTheDocument();
  });

  it("shows the failed step's userMessage below its message", async () => {
    renderDrawer(
      'failed',
      { vertexError: new Map([['v-1', { errorType: 'HTTPError', code: null, message: 'connect ECONNREFUSED', retryable: false, userMessage: 'Not repeated automatically.' }]]) },
    );
    await userEvent.click(screen.getByRole('tab', { name: /error/i }));
    expect(screen.getByText('connect ECONNREFUSED')).toBeInTheDocument();
    expect(screen.getByText('Not repeated automatically.')).toBeInTheDocument();
  });

  it('redacts a secret in the message and in the userMessage', async () => {
    const secret = 'https://api.example.com/v1?api_key=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
    renderDrawer(
      'failed',
      { vertexError: new Map([['v-1', { errorType: 'HTTPError', code: null, message: `GET ${secret}`, retryable: false, userMessage: `Check ${secret}` }]]) },
    );
    await userEvent.click(screen.getByRole('tab', { name: /error/i }));
    expect(screen.getByText(/^GET .*\[redacted\]/)).toBeInTheDocument();
    expect(screen.getByText(/^Check .*\[redacted\]/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('sk-ant-api03');
  });

  it('Ask Assist button writes a templated message to composerDraft (no auto-send)', async () => {
    renderDrawer(
      'failed',
      { vertexError: new Map([['v-1', { errorType: 'HTTPError', code: null, message: 'connect ECONNREFUSED', retryable: false, userMessage: null }]]) },
    );
    await userEvent.click(screen.getByTestId('ask-assist-to-fix'));
    await waitFor(() => {
      const draft = useAssistantStore.getState().composerDraft;
      expect(draft).toContain('"HTTP Call" step failed');
      expect(draft).toContain('connect ECONNREFUSED');
      expect(draft).toContain('"url": "https://example.com"');
    });
  });

  // The draft goes to a model vendor and into the stored conversation.
  it('Ask Assist takes no secret along, neither from the error nor from the inputs', async () => {
    renderDrawer('failed', {
      vertexError: new Map([['v-1', { errorType: 'HTTPError', code: null, message: 'GET /v1?api_key=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 failed', retryable: false, userMessage: null }]]),
    });
    await userEvent.click(screen.getByTestId('ask-assist-to-fix'));
    await waitFor(() => expect(useAssistantStore.getState().composerDraft).toContain('GET /v1?api_key=[redacted] failed'));
    const draft = useAssistantStore.getState().composerDraft;
    expect(draft).not.toContain('sk-ant-api03');
    expect(draft).toContain('"apiKey": "[redacted]"');
    expect(draft).toContain('"url": "https://example.com"');
  });

  it('Fix autonomously button is present on failed vertices', () => {
    renderDrawer(
      'failed',
      { vertexError: new Map([['v-1', { errorType: 'HTTPError', code: null, message: 'connect ECONNREFUSED', retryable: false, userMessage: null }]]) },
    );
    expect(screen.getByTestId('fix-autonomously')).toBeInTheDocument();
  });

  it('Fix autonomously button sets composerAutoSend=true and writes the canned template to composerDraft', async () => {
    renderDrawer(
      'failed',
      { vertexError: new Map([['v-1', { errorType: 'HTTPError', code: null, message: 'connect ECONNREFUSED', retryable: false, userMessage: null }]]) },
    );
    await userEvent.click(screen.getByTestId('fix-autonomously'));
    await waitFor(() => {
      const state = useAssistantStore.getState();
      expect(state.composerAutoSend).toBe(true);
      expect(state.composerDraft).toContain('Fix this flow autonomously');
      expect(state.composerDraft).toContain('HTTP Call');
    });
  });

  it('shows the empty-state copy when no run has been kicked off', () => {
    renderDrawer(undefined, { testRunId: null });
    expect(screen.getByText(/run the flow/i)).toBeInTheDocument();
  });

  it('clicking the close button calls onClose', async () => {
    const { onClose } = renderDrawer('built');
    await userEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});
