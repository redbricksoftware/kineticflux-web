import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { RunInspectPage } from '../RunInspectPage';

// ── API client mock ───────────────────────────────────────────────────────────

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

// ── xyflow mock — avoids ResizeObserver/canvas errors in jsdom ────────────────

vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ children }: { children?: ReactNode }) => (
    <div data-testid="react-flow">{children}</div>
  ),
  ReactFlowProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Background: () => null,
  MiniMap: () => null,
  Handle: () => null,
  Position: { Left: 'left', Right: 'right' },
  useReactFlow: () => ({ fitView: vi.fn() }),
}));

// ── Component manifests mock ──────────────────────────────────────────────────

vi.mock('@/pages/FlowsCanvasPage/Palette/useComponentManifests', () => ({
  useManifest: () => ({
    displayName: 'Webhook',
    category: 'TRIGGERS',
    version: '1',
    inputs: [],
    outputs: [{ name: 'output' }],
    icon: 'Webhook',
    componentId: 'core.webhook',
    assistEnabled: false,
  }),
  useManifests: () => new Map(),
  useComponentManifests: () => ({ data: [] }),
}));

import { client } from '@/api/client';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.clearAllMocks();
});

const mockRun = {
  flowRunId: 'run-abc123',
  flowId: 'flow-1',
  organizationId: 'org-1',
  status: RunStatusENUM.SUCCEEDED,
  triggeredBy: 'WEBHOOK',
  enqueuedAt: '2026-05-08T14:02:11Z',
  startedAt: '2026-05-08T14:02:11Z',
  finishedAt: '2026-05-08T14:02:17Z',
  flowSnapshot: {
    nodes: [
      {
        id: 'v1',
        type: 'componentNode',
        position: { x: 0, y: 0 },
        data: { componentId: 'core.webhook' },
      },
    ],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  },
};

const mockVertexResults = [
  {
    flowRunVertexResultId: 'vr-1',
    organizationId: 'org-1',
    flowRunId: 'run-abc123',
    vertexId: 'v1',
    componentId: 'core.webhook',
    vendor: null,
    status: 'BUILT',
    startedAt: '2026-05-08T14:02:11Z',
    finishedAt: '2026-05-08T14:02:15Z',
    durationMs: 4000,
    inputSummary: null,
    outputSummary: null,
    error: null,
    skipReason: null,
    reusedFromRunId: null,
    eventSeq: '1',
    createdAt: '2026-05-08T14:02:15Z',
  },
];

describe('RunInspectPage', () => {
  it('renders loading state initially', () => {
    vi.mocked(client.get).mockImplementation(() => new Promise(() => {}));

    render(
      wrapper({
        children: (
          <MemoryRouter initialEntries={['/organizations/org-1/runs/run-abc123/inspect']}>
            <Routes>
              <Route
                path="/organizations/:orgId/runs/:flowRunId/inspect"
                element={<RunInspectPage />}
              />
            </Routes>
          </MemoryRouter>
        ),
      }),
    );

    expect(screen.getByText('Loading run…')).toBeTruthy();
  });

  it('renders header and canvas with vertex status overlay on success', async () => {
    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: mockVertexResults });

    render(
      wrapper({
        children: (
          <MemoryRouter initialEntries={['/organizations/org-1/runs/run-abc123/inspect']}>
            <Routes>
              <Route
                path="/organizations/:orgId/runs/:flowRunId/inspect"
                element={<RunInspectPage />}
              />
            </Routes>
          </MemoryRouter>
        ),
      }),
    );

    // Canvas renders
    await waitFor(() => screen.getByTestId('react-flow'));

    // Status badge renders (Completed for SUCCEEDED) — may appear multiple times in header + meta
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);

    // Re-run button is disabled
    const rerunBtn = screen.getByRole('button', { name: /re-run/i });
    expect(rerunBtn).toBeTruthy();
    expect((rerunBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('renders 404 error state when run not found', async () => {
    const notFoundErr = Object.assign(new Error('Not found'), {
      response: { status: 404 },
    });
    vi.mocked(client.get).mockRejectedValue(notFoundErr);

    render(
      wrapper({
        children: (
          <MemoryRouter initialEntries={['/organizations/org-1/runs/run-missing/inspect']}>
            <Routes>
              <Route
                path="/organizations/:orgId/runs/:flowRunId/inspect"
                element={<RunInspectPage />}
              />
            </Routes>
          </MemoryRouter>
        ),
      }),
    );

    await waitFor(() => screen.getByText('Run not found.'));
    expect(screen.getByText('Run not found.')).toBeTruthy();
  });

  it('renders back link in the error state', async () => {
    const notFoundErr = Object.assign(new Error('Not found'), {
      response: { status: 404 },
    });
    vi.mocked(client.get).mockRejectedValue(notFoundErr);

    render(
      wrapper({
        children: (
          <MemoryRouter initialEntries={['/organizations/org-1/runs/run-missing/inspect']}>
            <Routes>
              <Route
                path="/organizations/:orgId/runs/:flowRunId/inspect"
                element={<RunInspectPage />}
              />
            </Routes>
          </MemoryRouter>
        ),
      }),
    );

    await waitFor(() => screen.getByText('Back to logs'));
    expect(screen.getByText('Back to logs')).toBeTruthy();
  });
});
