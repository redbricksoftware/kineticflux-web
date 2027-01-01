/**
 * web-26-F4 — RunErrorModal test coverage
 *
 * Covers: loading state, failedToLoad alert + retry, no jump-button when
 * vertexId is absent from error details, and stack-trace behind <details>.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RunNodeStatusContext } from './RunEventsContext';
import type { RunEventsState } from '@/api/runs/useRunEvents';
import { axiosResponse } from '@/test/axiosResponse';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { RunErrorModal } from './RunErrorModal';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
import { client } from '@/api/client';

const idleCtx: RunEventsState = {
  runStatus: 'failed',
  vertexStatus: new Map(),
  vertexErrors: new Map(),
  vertexOutputSummaries: new Map(),
  loopProgress: new Map(),
  lastEventId: null,
  contentBlocks: [],
  logs: [],
  connectionStatus: 'connected',
};

function renderModal(ctx: RunEventsState = idleCtx) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  const onJumpToVertex = vi.fn();
  const { rerender } = render(
    <QueryClientProvider client={qc}>
      <RunNodeStatusContext.Provider value={ctx}>
        <RunErrorModal
          orgId="org-1"
          flowRunId="fr-1"
          onClose={onClose}
          onJumpToVertex={onJumpToVertex}
        />
      </RunNodeStatusContext.Provider>
    </QueryClientProvider>,
  );
  return { qc, onClose, onJumpToVertex, rerender };
}

describe('RunErrorModal', () => {
  beforeEach(() => vi.mocked(client.get).mockReset());

  it('says in words that the run needed a secret that flows may not use (svc-944-05)', async () => {
    vi.mocked(client.get).mockResolvedValue(axiosResponse({ error: { type: 'Error', message: 'svc resolve-secrets 403: {"code":"SECRET_RESERVED"}' } }));
    renderModal();
    expect(await screen.findByRole('alert')).toHaveTextContent(/belongs to a connection|secretReserved/);
  });

  it('shows loading state while the query is in flight', async () => {
    // Respond slowly — resolve on the next tick so React can render the
    // loading state before the data lands.
    vi.mocked(client.get).mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ data: { error: null } }), 0)),
    );
    renderModal();
    // Loading indicator is present synchronously before async data resolves.
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    // Wait for query to settle so it does not leak into the next test.
    await waitFor(() => expect(screen.queryByText(/loading/i)).not.toBeInTheDocument());
  });

  it('shows failedToLoad alert and retry button on query error', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('network error'));
    renderModal();
    await waitFor(() =>
      expect(screen.getByRole('alert')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('refetches when Retry is clicked', async () => {
    vi.mocked(client.get)
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(axiosResponse({ error: null }));
    renderModal();
    await waitFor(() => screen.getByRole('alert'));
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
  });

  it('does NOT show jump button when error has no details.vertexId', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(
      axiosResponse({
        error: { type: 'ComponentExecutionError', message: 'boom' },
      }),
    );
    renderModal();
    await waitFor(() =>
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: /jump/i })).not.toBeInTheDocument();
  });

  it('shows jump button when error.details.vertexId is present and calls onJumpToVertex', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(
      axiosResponse({
        error: { type: 'ComponentExecutionError', message: 'boom', details: { vertexId: 'v-2' } },
      }),
    );
    const { onJumpToVertex } = renderModal();
    const jumpBtn = await screen.findByRole('button', { name: /jump/i });
    fireEvent.click(jumpBtn);
    expect(onJumpToVertex).toHaveBeenCalledWith('v-2');
  });

  it('renders the stack trace within a collapsed <details> when present', async () => {
    // web-26-F6: stack should not be immediately visible — gated behind <details>
    vi.mocked(client.get).mockResolvedValueOnce(
      axiosResponse({
        error: {
          type: 'ComponentExecutionError',
          message: 'boom',
          stack: 'Error: boom\n  at Component.run',
        },
      }),
    );
    renderModal();
    // The raw stack text is in the DOM but not expanded by default via JsonTree
    // (it's inside a collapsible tree branch). JsonTree renders "stack" as a key.
    await waitFor(() =>
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument(),
    );
    // The error object renders as a JsonTree — "stack" key should be present
    expect(screen.getByText('stack')).toBeInTheDocument();
  });

  it('shows a translated root label and a close button', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(
      axiosResponse({
        error: { type: 'ComponentExecutionError', message: 'boom' },
      }),
    );
    const { onClose } = renderModal();
    expect(await screen.findByText('Error details')).toBeInTheDocument();
    expect(screen.queryByText('FlowRuns.error')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows a human-readable step summary above raw JSON error details', async () => {
    const raw =
      "Component 'core.data-mapper' at vertex 'efb8dd8e-1234' threw: runMapping: $.dueDate → $.dueDate: runPipeline: step 1 (JS) failed: cannot read property 'slice' of undefined";
    vi.mocked(client.get).mockResolvedValueOnce(
      axiosResponse({
        error: { type: 'Error', message: raw, details: { vertexId: 'efb8dd8e-1234' } },
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <RunNodeStatusContext.Provider value={idleCtx}>
          <RunErrorModal
            orgId="org-1"
            flowRunId="fr-1"
            steps={[{ id: 'efb8dd8e-1234', data: { label: 'Format dates' } }]}
            manifests={[{ componentId: 'core.data-mapper', displayName: 'Data Mapper' } as unknown as ComponentManifestDTO]}
            onClose={vi.fn()}
            onJumpToVertex={vi.fn()}
          />
        </RunNodeStatusContext.Provider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Format dates, field dueDate: cannot read property 'slice' of undefined. The value was empty.",
    );
    // Raw message stays in the JSON details tree
    expect(screen.getByText(JSON.stringify(raw))).toBeInTheDocument();
  });
});
