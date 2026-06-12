import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import type { ReactNode } from 'react';
import { VertexRunButton } from './VertexRunButton';
import { CanvasRunControlsContext, type CanvasRunControls } from './CanvasRunControlsContext';
import { RunEventsContext } from '../runs/RunEventsContext';
import type { RunEventsState } from '../runs/useRunEvents';

vi.mock('@/auth/authStore', () => {
  const state = {
    userPermissions: [{ organizationId: 'org-1' }],
    accessToken: null as string | null,
    hasPermission: () => false,
  };
  const useAuthStore = (sel: (s: typeof state) => unknown) => sel(state);
  useAuthStore.getState = () => state;
  return { useAuthStore };
});

const idleRunEvents: RunEventsState = {
  runStatus: 'idle',
  vertexStatus: new Map(),
  vertexErrors: new Map(),
  vertexOutputSummaries: new Map(),
  lastEventId: null,
  contentBlocks: [],
  loopProgress: new Map(),
  logs: [],
};

function wrap(
  ui: ReactNode,
  controls: Partial<CanvasRunControls> = {},
  events: RunEventsState = idleRunEvents,
) {
  const value: CanvasRunControls = {
    flowId: 'flow-1',
    activeFlowRunId: null,
    canExecute: true,
    dirty: false,
    ensureSaved: vi.fn(async () => {}),
    onRunStarted: vi.fn(),
    onNodeInputChange: vi.fn(),
    ...controls,
  };
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: {
        retry: false,
        // Suppress unhandled-rejection noise: VertexRunButton uses `void executeRun()`
        // which swallows mutation errors (web-24-F1 tracked in cluster #11).
        // Without this, rejected mutateAsync surfaces as a test-environment error.
        onError: () => { /* handled by component's future error surfacing */ },
      },
    },
  });
  return {
    value,
    ...render(
      // Use /flows so useActiveOrgId treats the path as org-scoped and
      // resolves primaryOrgId = 'org-1', avoiding an empty-string orgId in
      // the POST URL.
      <MemoryRouter initialEntries={['/flows/flow-1']}>
        <QueryClientProvider client={qc}>
          <RunEventsContext.Provider value={events}>
            <CanvasRunControlsContext.Provider value={value}>
              {ui}
            </CanvasRunControlsContext.Provider>
          </RunEventsContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  };
}

describe('VertexRunButton', () => {
  beforeEach(() => {
    server.resetHandlers();
  });

  it('renders nothing when canExecute is false', () => {
    wrap(<VertexRunButton vertexId="v-1" />, { canExecute: false });
    expect(screen.queryByTestId('vertex-run-button')).toBeNull();
  });

  it('renders nothing when flowId is null', () => {
    wrap(<VertexRunButton vertexId="v-1" />, { flowId: null });
    expect(screen.queryByTestId('vertex-run-button')).toBeNull();
  });

  it('on click (clean), POSTs partial run with RERUN_ALL and calls onRunStarted', async () => {
    let capturedBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ flowRunId: 'run-9', kind: 'PARTIAL' });
      }),
    );
    const { value } = wrap(<VertexRunButton vertexId="v-A" />);
    fireEvent.click(screen.getByTestId('vertex-run-button'));
    await waitFor(() => expect(value.onRunStarted).toHaveBeenCalledWith('run-9', { seedBuildingVertexId: 'v-A' }));
    expect(capturedBody).toEqual({ targetVertexId: 'v-A', reuseStrategy: 'RERUN_ALL' });
  });

  it('on click while dirty, opens save-before-running dialog instead of running', async () => {
    let postCalled = false;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', () => {
        postCalled = true;
        return HttpResponse.json({ flowRunId: 'x', kind: 'PARTIAL' });
      }),
    );
    wrap(<VertexRunButton vertexId="v-1" />, { dirty: true });
    fireEvent.click(screen.getByTestId('vertex-run-button'));
    expect(await screen.findByText(/unsaved changes/i)).toBeInTheDocument();
    expect(postCalled).toBe(false);
  });

  it('Save & Run flow: ensureSaved → POST → onRunStarted', async () => {
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', () =>
        HttpResponse.json({ flowRunId: 'run-2', kind: 'PARTIAL' }),
      ),
    );
    const { value } = wrap(<VertexRunButton vertexId="v-1" />, { dirty: true });
    fireEvent.click(screen.getByTestId('vertex-run-button'));
    fireEvent.click(await screen.findByRole('button', { name: /save & run/i }));
    await waitFor(() => expect(value.ensureSaved).toHaveBeenCalled());
    await waitFor(() => expect(value.onRunStarted).toHaveBeenCalledWith('run-2', { seedBuildingVertexId: 'v-1' }));
  });

  it('disabled while a run is in flight', () => {
    wrap(<VertexRunButton vertexId="v-1" />, {}, { ...idleRunEvents, runStatus: 'running' });
    const btn = screen.getByTestId('vertex-run-button');
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', 'A run is already in flight.');
  });

  // web-24-F4: partial-run failure path — onRunStarted must NOT fire on error.
  it('does not call onRunStarted when the partial-run POST returns an error', async () => {
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', () =>
        HttpResponse.json({ message: 'Budget exceeded' }, { status: 422 }),
      ),
    );
    const { value } = wrap(<VertexRunButton vertexId="v-fail" />);
    fireEvent.click(screen.getByTestId('vertex-run-button'));
    // Wait for the mutation to settle (button re-enables after the failed POST).
    await waitFor(() => expect(screen.getByTestId('vertex-run-button')).not.toBeDisabled());
    // The component currently swallows the mutation error (web-24-F1, tracked in
    // cluster #11). For now, just assert onRunStarted is never called on failure.
    expect(value.onRunStarted).not.toHaveBeenCalled();
  });
});
