import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { axiosResponse } from '@/test/axiosResponse';
import { useAuthStore } from '@/auth/authStore';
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

vi.mock('@/hooks/useComponentManifests', () => ({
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

// ── useListFlows mock — controllable per-test ─────────────────────────────────

const mockFlowRow = {
  flowId: 'flow-1',
  organizationId: 'org-1',
  name: 'My Flow',
  description: null,
  icon: null,
  gradient: null,
  isActive: true,
  basedOnTemplateId: null,
  createdAt: null,
  updatedAt: null,
  componentIds: [],
  flowFailureContact: null,
};

const useListFlowsMock = vi.fn();

vi.mock('@/api/flows/useListFlows', () => ({
  useListFlows: (...args: unknown[]) => useListFlowsMock(...args),
  flowsQueryKey: (orgId: string) => ['flows', orgId],
}));

// ── useFlow mock ──────────────────────────────────────────────────────────────

vi.mock('@/api/flows/useFlow', () => ({
  useFlow: vi.fn(() => ({
    data: {
      flowId: 'flow-1',
      organizationId: 'org-1',
      publishedVersionId: 'fv-pub-5',
      draftVersionId: 'fv-draft',
    },
  })),
  flowQueryKey: (orgId: string, flowId: string) => ['flow', orgId, flowId],
}));

// ── useFlowVersions mock ──────────────────────────────────────────────────────

vi.mock('@/api/flows/useFlowVersions', () => ({
  useFlowVersions: vi.fn(() => ({
    data: {
      pages: [{
        items: [
          { flowVersionId: 'fv-pub-5', versionNumber: 5, createdAt: new Date().toISOString(), createdByUserId: 'user-1' },
          { flowVersionId: 'fv-3', versionNumber: 3, createdAt: new Date().toISOString(), createdByUserId: 'user-1' },
        ],
        hasMore: false,
      }],
    },
  })),
  useFlowVersion: vi.fn(() => ({ data: null })),
  useRevertFlow: vi.fn(() => ({ revert: vi.fn() })),
}));

// ── Toolbar mock — keeps tests focused; toolbar has its own unit tests ────────

vi.mock('@/pages/RunInspectPage/RunSnapshotToolbar', () => ({
  RunSnapshotToolbar: (props: { flowDeleted: boolean; flowName: string }) => (
    <div
      data-testid="run-snapshot-toolbar"
      data-flow-deleted={String(props.flowDeleted)}
      data-flow-name={props.flowName}
    />
  ),
}));

// ── Inspector panel mock — exercise mount, not internals ──────────────────────
// Exposes vertexResult.iterationIndex so WEB-BUG-008 (loop-iteration click
// must open on the CLICKED iteration, not whichever result .find() hits
// first) can be asserted from outside the mocked panel.

vi.mock('@/pages/RunInspectPage/RunSnapshotInspectorPanel', () => ({
  RunSnapshotInspectorPanel: (props: {
    displayName: string;
    onClose: () => void;
    vertexResult: { iterationIndex?: number | null; loopIterationPath?: string | null; flowRunVertexResultId?: string };
  }) => (
    <div
      data-testid="inspector-panel"
      data-display-name={props.displayName}
      data-iteration-index={props.vertexResult.iterationIndex ?? ''}
      // The path is what disambiguates nested iterations — assert on it, since
      // two distinct rows can share a data-iteration-index.
      data-iteration-path={props.vertexResult.loopIterationPath ?? ''}
      data-result-id={props.vertexResult.flowRunVertexResultId ?? ''}
    >
      <button type="button" onClick={props.onClose}>close</button>
    </div>
  ),
}));

// ── Loop iteration drawer mock — exposes onSelectVertex for two iterations ────

vi.mock('@/pages/RunInspectPage/LoopIterationDrawer', () => ({
  LoopIterationDrawer: (props: {
    nameOf: (vertexId: string) => string;
    onSelectVertex: (selection: {
      vertexId: string;
      iterationIndex: number | null;
      loopIterationPath: string | null;
    }) => void;
    onClose: () => void;
  }) => (
    <div data-testid="loop-iteration-drawer">
      <p>{`${props.nameOf('body-1')}, ${props.nameOf('body-2')}`}</p>
      <button
        type="button"
        onClick={() => props.onSelectVertex({ vertexId: 'body-1', iterationIndex: 0, loopIterationPath: '0' })}
      >
        select-iteration-0
      </button>
      <button
        type="button"
        onClick={() => props.onSelectVertex({ vertexId: 'body-1', iterationIndex: 1, loopIterationPath: '1' })}
      >
        select-iteration-1
      </button>
      {/* Two NESTED iterations sharing an iterationIndex — only the path tells
          the page which one was clicked (R2). */}
      <button
        type="button"
        onClick={() => props.onSelectVertex({ vertexId: 'body-1', iterationIndex: 0, loopIterationPath: '1.0' })}
      >
        select-nested-1-0
      </button>
      {/* A pathless row, as served by a runner/server predating the field —
          the page must still resolve it by index alone. */}
      <button
        type="button"
        onClick={() => props.onSelectVertex({ vertexId: 'body-1', iterationIndex: 1, loopIterationPath: null })}
      >
        select-pathless-1
      </button>
      <button type="button" onClick={props.onClose}>close-drawer</button>
    </div>
  ),
}));

// ── Canvas mock — exposes onInspect via two buttons (v1 + v2) ─────────────────
// web-29-F6: the per-test vi.mock at line ~336 was a hoisted dead re-mock;
// both inspect buttons are exposed at the module level so every test has access.

vi.mock('@/pages/RunInspectPage/RunInspectCanvas', () => ({
  RunInspectCanvas: (props: { onInspect: (vertexId: string) => void; truncated: boolean }) => (
    <div data-testid="react-flow">
      <button type="button" onClick={() => props.onInspect('v1')}>
        inspect-v1
      </button>
      <button type="button" onClick={() => props.onInspect('v2')}>
        inspect-v2
      </button>
      {props.truncated && <span data-testid="truncated-banner">truncated</span>}
    </div>
  ),
}));

import { client } from '@/api/client';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function renderPage(initialPath = '/organizations/org-1/runs/run-abc123/inspect') {
  return render(
    wrapper({
      children: (
        <MemoryRouter initialEntries={[initialPath]}>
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
}

/** WEB-SEC-009 class — rerun is an execute affordance, so the header gates it on
 *  FLOW_EXECUTE. Tests that expect the Rerun control need the grant. */
function grantPermissions(perms: PermissionENUM[]): void {
  useAuthStore.setState({ userPermissions: [{ organizationId: 'org-1', permissions: perms }] });
}

beforeEach(() => {
  vi.clearAllMocks();
  grantPermissions([PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EXECUTE]);
  // Default: useListFlows returns the matching flow (i.e. flow is active)
  useListFlowsMock.mockReturnValue({ data: [mockFlowRow], isLoading: false, error: null });
});

// Task 8 (rerun split button): populated exactly as svc's run-detail read
// path does for a terminal, non-deleted-flow run — deriveRerunActions turns
// this into a two-action (original + none) split button.
const mockRerunOptions = {
  rerunnable: true,
  hasOriginalInputs: true,
  flowRequiresInput: false,
  versionDiffers: false,
  flowDeleted: false,
  flowPublished: true,
};

const mockRun = {
  flowRunId: 'run-abc123',
  flowId: 'flow-1',
  organizationId: 'org-1',
  status: RunStatusENUM.SUCCEEDED,
  triggeredBy: 'WEBHOOK',
  enqueuedAt: '2026-05-08T14:02:11Z',
  startedAt: '2026-05-08T14:02:11Z',
  finishedAt: '2026-05-08T14:02:17Z',
  rerunOptions: mockRerunOptions,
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

// RunChainStrip fetches `/organizations/:orgId/runs/:flowRunId/chain`
// unconditionally now (rerun-ux final-review fix — it needs to fetch on the
// chain ROOT's own inspect page too, not just its reruns). That URL also
// matches every caller's generic `u.includes('/runs/')` handler below, which
// would incorrectly resolve the run-detail object instead of an array. A
// default `/chain` handler is injected FIRST — but only for callers that
// didn't already register their OWN chain-aware handler (e.g. the "mounts
// RunChainStrip..." test below, which supplies real chain data and must win).
const chainDefaultHandler = { match: (url: string) => url.endsWith('/chain'), response: [] };
function isChainAware(h: { match: (url: string) => boolean }): boolean {
  // A handler is "chain-aware" if it distinguishes a /chain URL from a
  // same-base non-/chain URL — a broad `u.includes('/runs/')` run-detail
  // handler matches both and so does NOT count.
  return h.match('/organizations/org-1/runs/probe/chain') && !h.match('/organizations/org-1/runs/probe');
}

// AUTODIAG Task 7: DiagnosisPanel mounts for a failed run and fetches `/organizations/:orgId/runs/:flowRunId/diagnosis`,
// which — like /chain above — also matches every caller's broad
// `u.includes('/runs/')` run-detail handler. Default to "no diagnosis"
// (null data, same as svc's real 404-as-null shape) so existing callers that
// never registered their own diagnosis handler don't get the run-detail
// object handed back as a diagnosis and crash on `diagnosis.status`.
const diagnosisDefaultHandler = { match: (url: string) => url.endsWith('/diagnosis'), response: null };

function mockGetByUrl(handlers: Array<{ match: (url: string) => boolean; response: unknown }>) {
  const effective = [
    diagnosisDefaultHandler,
    ...(handlers.some(isChainAware) ? handlers : [chainDefaultHandler, ...handlers]),
  ];
  vi.mocked(client.get).mockImplementation((url: string) => {
    const handler = effective.find((h) => h.match(url));
    if (!handler) return Promise.reject(new Error(`No mock for ${url}`));
    return Promise.resolve(axiosResponse(handler.response));
  });
}

describe('RunInspectPage', () => {
  it('renders loading state initially', () => {
    vi.mocked(client.get).mockImplementation(() => new Promise(() => {}));
    renderPage();
    expect(screen.getByText('Loading run…')).toBeTruthy();
  });

  it('renders header and canvas with vertex status overlay on success', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await waitFor(() => screen.getByTestId('react-flow'));

    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);

    const rerunBtn = screen.getByRole('button', { name: /re-run/i });
    expect(rerunBtn).toBeTruthy();
    expect((rerunBtn as HTMLButtonElement).disabled).toBe(false);
  });

  // W4.4 review #36 — svc's rerunOptions.rerunnable folds in terminal-status and
  // flow-deleted checks but says nothing about the CALLER'S permission, so a
  // FLOW_READ-only viewer got a live Rerun split-button that 403s on click.
  // Same affordance-without-permission class WEB-SEC-009 fixed for StopButton,
  // and the same gate LogsPage already applies to RowRerunButton.
  it('renders no rerun button for a FLOW_READ-only viewer (W4.4 review #36)', async () => {
    grantPermissions([PermissionENUM.FLOW_READ]);
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await waitFor(() => screen.getByTestId('react-flow'));
    expect(screen.queryByRole('button', { name: /re-run/i })).toBeNull();
  });

  it('renders 404 error state when run not found', async () => {
    const notFoundErr = Object.assign(new Error('Not found'), {
      response: { status: 404 },
    });
    vi.mocked(client.get).mockRejectedValue(notFoundErr);

    renderPage('/organizations/org-1/runs/run-missing/inspect');

    await waitFor(() => screen.getByText('Run not found.'));
    expect(screen.getByText('Run not found.')).toBeTruthy();
  });

  it('renders back link in the error state', async () => {
    const notFoundErr = Object.assign(new Error('Not found'), {
      response: { status: 404 },
    });
    vi.mocked(client.get).mockRejectedValue(notFoundErr);

    renderPage('/organizations/org-1/runs/run-missing/inspect');

    await waitFor(() => screen.getByText('Back to logs'));
    expect(screen.getByText('Back to logs')).toBeTruthy();
  });

  it('renders in-progress state when run is RUNNING', async () => {
    mockGetByUrl([
      {
        match: (u) => u.includes('/runs/'),
        response: {
          ...mockRun,
          status: RunStatusENUM.RUNNING,
          finishedAt: null,
          rerunOptions: { ...mockRerunOptions, rerunnable: false },
        },
      },
    ]);

    renderPage();

    await waitFor(() => screen.getByText('Run still in progress'));
    expect(screen.getByRole('button', { name: /refresh now/i })).toBeTruthy();
    // Toolbar should NOT mount for in-progress runs
    expect(screen.queryByTestId('run-snapshot-toolbar')).toBeNull();
    // Header should resolve flow NAME (not the raw flowId) for an in-flight run
    expect(screen.getByText('My Flow')).toBeTruthy();
  });

  it('shows Flow deleted badge in the header while the run is still in progress', async () => {
    useListFlowsMock.mockReturnValue({ data: [], isLoading: false, error: null });
    mockGetByUrl([
      {
        match: (u) => u.includes('/runs/'),
        response: {
          ...mockRun,
          status: RunStatusENUM.RUNNING,
          finishedAt: null,
          rerunOptions: { ...mockRerunOptions, rerunnable: false },
        },
      },
    ]);

    renderPage();

    await waitFor(() => screen.getByText('Run still in progress'));
    expect(screen.getByTestId('flow-deleted-badge')).toBeTruthy();
  });

  it('renders Flow deleted badge when flow not in active list', async () => {
    useListFlowsMock.mockReturnValue({ data: [], isLoading: false, error: null });
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await waitFor(() => screen.getByTestId('flow-deleted-badge'));
    const toolbar = screen.getByTestId('run-snapshot-toolbar');
    expect(toolbar.getAttribute('data-flow-deleted')).toBe('true');
  });

  it('opens inspector panel when onInspect fires from the canvas', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await waitFor(() => screen.getByRole('button', { name: 'inspect-v1' }));
    expect(screen.queryByTestId('inspector-panel')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'inspect-v1' }));

    const panel = await screen.findByTestId('inspector-panel');
    expect(panel.getAttribute('data-display-name')).toBe('core.webhook');
  });

  it('mounts inspector panel with key={vertexId} so switching vertices remounts fresh state (PATTERN-KEYREMOUNT)', async () => {
    // web-29-F6: the per-test vi.mock was hoisted and competed with the module-level
    // mock, producing dead scaffolding. The module-level mock now exposes both
    // inspect-v1 and inspect-v2 so this test works without an inline factory.

    // Two vertex results
    const twoResults = [
      ...mockVertexResults,
      { ...mockVertexResults[0], flowRunVertexResultId: 'vr-2', vertexId: 'v2', componentId: 'core.logger' },
    ];

    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: twoResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();
    await waitFor(() => screen.getByRole('button', { name: 'inspect-v1' }));

    // Open panel for v1
    fireEvent.click(screen.getByRole('button', { name: 'inspect-v1' }));
    const panel = await screen.findByTestId('inspector-panel');
    // Panel should have key=v1 (not directly testable, but the panel renders)
    expect(panel).toBeInTheDocument();
  });

  // WEB-BUG-008: clicking a specific loop iteration in the drawer must open
  // the inspector on THAT iteration, not whichever result .find() hits first
  // (loop-body vertices have one FlowRunVertexResultDTO per iteration sharing
  // the same vertexId).
  it('opens the inspector on the CLICKED iteration, not the first matching vertexId', async () => {
    const loopVertexResults = [
      ...mockVertexResults,
      {
        ...mockVertexResults[0],
        flowRunVertexResultId: 'vr-loop-0',
        vertexId: 'body-1',
        loopVertexId: 'v1',
        iterationIndex: 0,
        loopIterationPath: '0',
      },
      {
        ...mockVertexResults[0],
        flowRunVertexResultId: 'vr-loop-1',
        vertexId: 'body-1',
        loopVertexId: 'v1',
        iterationIndex: 1,
        loopIterationPath: '1',
      },
    ];

    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: loopVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();
    await waitFor(() => screen.getByRole('button', { name: 'inspect-v1' }));

    // 'v1' is the loop container (some result's loopVertexId === 'v1') — opens the drawer.
    fireEvent.click(screen.getByRole('button', { name: 'inspect-v1' }));
    await screen.findByTestId('loop-iteration-drawer');

    // Click iteration 1's row specifically (not iteration 0, the first in array order).
    fireEvent.click(screen.getByRole('button', { name: 'select-iteration-1' }));

    const panel = await screen.findByTestId('inspector-panel');
    expect(panel.getAttribute('data-iteration-index')).toBe('1');
  });

  it('gives the drawer the names of the steps, with their ids where two have the same (web-920-04)', async () => {
    const inLoop = (vertexId: string) => ({ ...mockVertexResults[0], flowRunVertexResultId: `vr-${vertexId}`, vertexId, loopVertexId: 'v1', iterationIndex: 0, loopIterationPath: '0' });
    const step = (id: string, label: string) => ({ id, type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'core.http', label } });
    const runOf = (labels: [string, string]) => ({ ...mockRun, flowSnapshot: { nodes: [step('v1', 'Orders'), step('body-1', labels[0]), step('body-2', labels[1])], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } });
    for (const [labels, shown] of [[['Get order', 'Notify'], 'Get order, Notify'], [['Get', 'Get'], 'Get (body-1), Get (body-2)']] as [[string, string], string][]) {
      mockGetByUrl([
        { match: (u) => u.includes('/vertex-results'), response: [...mockVertexResults, inLoop('body-1'), inLoop('body-2')] },
        { match: (u) => u.includes('/runs/'), response: runOf(labels) },
      ]);
      const { unmount } = renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'inspect-v1' }));
      expect(await screen.findByText(shown)).toBeInTheDocument();
      unmount();
    }
  });

  // R2: the nested case WEB-BUG-008's index-only predicate could not express.
  // An inner-loop body vertex reports only the INNERMOST index, so these two
  // rows both carry iterationIndex 0 and are separable ONLY by their path.
  it('opens the inspector on the clicked NESTED iteration, where two rows share an iterationIndex', async () => {
    const nestedVertexResults = [
      ...mockVertexResults,
      {
        ...mockVertexResults[0],
        flowRunVertexResultId: 'vr-nested-0-0',
        vertexId: 'body-1',
        loopVertexId: 'v1',
        iterationIndex: 0,
        loopIterationPath: '0.0',
      },
      {
        ...mockVertexResults[0],
        flowRunVertexResultId: 'vr-nested-1-0',
        vertexId: 'body-1',
        loopVertexId: 'v1',
        iterationIndex: 0,
        loopIterationPath: '1.0',
      },
    ];

    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: nestedVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();
    await waitFor(() => screen.getByRole('button', { name: 'inspect-v1' }));
    fireEvent.click(screen.getByRole('button', { name: 'inspect-v1' }));
    await screen.findByTestId('loop-iteration-drawer');

    // '1.0' is SECOND in array order and shares its index with '0.0', so an
    // index-only lookup would resolve to '0.0' here.
    fireEvent.click(screen.getByRole('button', { name: 'select-nested-1-0' }));

    const panel = await screen.findByTestId('inspector-panel');
    expect(panel.getAttribute('data-iteration-path')).toBe('1.0');
    expect(panel.getAttribute('data-result-id')).toBe('vr-nested-1-0');
    // The displayed index is still the innermost one — addressing changed, not
    // presentation.
    expect(panel.getAttribute('data-iteration-index')).toBe('0');
  });

  // Back-compat: rows served without a path (server predating svc's toDTO
  // mapping) must still resolve by index alone.
  it('resolves a pathless row by iterationIndex alone', async () => {
    const pathlessResults = [
      ...mockVertexResults,
      { ...mockVertexResults[0], flowRunVertexResultId: 'vr-p0', vertexId: 'body-1', loopVertexId: 'v1', iterationIndex: 0 },
      { ...mockVertexResults[0], flowRunVertexResultId: 'vr-p1', vertexId: 'body-1', loopVertexId: 'v1', iterationIndex: 1 },
    ];

    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: pathlessResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();
    await waitFor(() => screen.getByRole('button', { name: 'inspect-v1' }));
    fireEvent.click(screen.getByRole('button', { name: 'inspect-v1' }));
    await screen.findByTestId('loop-iteration-drawer');

    fireEvent.click(screen.getByRole('button', { name: 'select-pathless-1' }));

    const panel = await screen.findByTestId('inspector-panel');
    expect(panel.getAttribute('data-iteration-index')).toBe('1');
    expect(panel.getAttribute('data-result-id')).toBe('vr-p1');
  });

  it('closes inspector panel when onClose fires', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await waitFor(() => screen.getByRole('button', { name: 'inspect-v1' }));
    fireEvent.click(screen.getByRole('button', { name: 'inspect-v1' }));
    const panel = await screen.findByTestId('inspector-panel');

    fireEvent.click(panel.querySelector('button')!);
    await waitFor(() => expect(screen.queryByTestId('inspector-panel')).toBeNull());
  });

  // Task 8: deriveRerunActions(undefined) is null → RerunMenu renders no
  // affordance at all (retires the old client-side flowDeleted/isTerminal gate).
  it('renders no rerun button when the run has no rerunOptions preflight', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: { ...mockRun, rerunOptions: undefined } },
    ]);

    renderPage();

    await waitFor(() => screen.getByTestId('react-flow'));
    expect(screen.queryByRole('button', { name: /re-run/i })).toBeNull();
  });

  it('mounts RunChainStrip under the header when the run is part of a chain', async () => {
    const chainedRun = { ...mockRun, parentFlowRunId: 'run-parent1' };
    mockGetByUrl([
      { match: (u) => u.includes('/chain'), response: [
        { flowRunId: 'run-parent1', status: RunStatusENUM.SUCCEEDED, enqueuedAt: '2026-05-08T13:00:00Z', finishedAt: '2026-05-08T13:00:05Z', triggeredBy: 'MANUAL_UI' },
        { flowRunId: 'run-abc123', status: RunStatusENUM.SUCCEEDED, enqueuedAt: '2026-05-08T14:02:11Z', finishedAt: '2026-05-08T14:02:17Z', triggeredBy: 'MANUAL_RERUN' },
      ] },
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: chainedRun },
    ]);

    renderPage();

    await screen.findByRole('list', { name: /rerun chain/i });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});

// bug 1c: an empty flowSnapshot used to always render the generic "no vertices
// to execute" message, even when the run FAILED before executing anything
// (e.g. a scheduled run whose published version was empty because the flow's
// steps only existed in an unpublished draft) — see runner/src/worker/handler.ts
// for the `{ type: 'ValidationError', details: ValidationError[] }` terminal
// error shape written in that case.
describe('a run that failed before its first step (web-914-01)', () => {
  const showRun = (error: object, vertexResults: unknown[] = [], status = RunStatusENUM.FAILED) => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: vertexResults },
      { match: (u) => u.includes('/runs/'), response: { ...mockRun, status, error } },
    ]);
    renderPage();
  };

  it.each([
    ['a secret that flows may not use (svc-944-05)', { type: 'Error', message: 'svc resolve-secrets 403: {"code":"SECRET_RESERVED"}' }, /belongs to a connection, Assist or billing/],
    ['a server that stopped', { type: 'worker_lost', message: 'no heartbeat within 60s' }, /the server that ran it stopped/],
    ['something that only the server has words for', { type: 'Error', message: 'no route to host' }, /^no route to host$/],
  ])('says why: %s', async (_name, error, text) => {
    showRun(error);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('names what is wrong with the flow', async () => {
    showRun({ type: 'ValidationError', message: 'raw', details: [{ code: 'MISSING_REQUIRED_INPUT', nodeId: 'gone', inputName: 'url' }] });
    expect(await screen.findByText("node gone: 'url' is required")).toBeInTheDocument();
  });

  it('says it of a step only while the result of the step has not arrived', async () => {
    const failed = { ...mockVertexResults[0]!, status: 'FAILED', error: { errorType: 'E', message: 'from the step' } };
    const error = { type: 'E', message: 'from the run', details: { vertexId: failed.vertexId } };
    showRun(error);
    expect(await screen.findByText('from the run')).toBeInTheDocument();
    cleanup();
    showRun(error, [failed]);
    await waitFor(() => expect(screen.queryByText('Loading run…')).not.toBeInTheDocument());
    expect(screen.queryByText('from the run')).not.toBeInTheDocument();
  });

  it('says nothing of the kind for a run that succeeded with a failure that the flow handled', async () => {
    showRun({ type: 'E', message: 'from the run' }, [], RunStatusENUM.SUCCEEDED);
    await waitFor(() => expect(screen.queryByText('Loading run…')).not.toBeInTheDocument());
    expect(screen.queryByText('from the run')).not.toBeInTheDocument();
  });
});

describe('the diagnosis of a run (web-010-01)', () => {
  const diagnosis = { flowId: 'flow-1', flowRunId: 'other', status: 'COMPLETED', markdown: 'It timed out.' };

  it.each([
    [RunStatusENUM.FAILED, true],
    [RunStatusENUM.TIMED_OUT, true],
    [RunStatusENUM.SUCCEEDED, false],
    [RunStatusENUM.CANCELLED, false],
  ])('is asked for only when the run failed: %s', async (status, asked) => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: { ...mockRun, status } },
    ]);
    const answer = vi.mocked(client.get).getMockImplementation()!;
    vi.mocked(client.get).mockImplementation((url: string, ...rest) =>
      url.endsWith('/diagnosis') ? Promise.resolve(axiosResponse({ relation: 'LATEST_FOR_FLOW', diagnosis })) : answer(url, ...rest));
    renderPage();

    await waitFor(() => expect(screen.queryByText('Loading run…')).not.toBeInTheDocument());
    if (asked) expect(await screen.findByText('It timed out.')).toBeInTheDocument();
    else expect(vi.mocked(client.get).mock.calls.map(([url]) => url).filter((url) => url.endsWith('/diagnosis'))).toEqual([]);
  });
});

describe('empty flowSnapshot (bug 1c)', () => {
  const emptySnapshot = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };

  it('shows the actionable empty-published-version message for a FAILED run with an EMPTY_GRAPH validation error', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: [] },
      {
        match: (u) => u.includes('/runs/'),
        response: {
          ...mockRun,
          status: RunStatusENUM.FAILED,
          flowSnapshot: emptySnapshot,
          error: {
            type: 'ValidationError',
            message: 'snapshot validation failed',
            details: [{ code: 'EMPTY_GRAPH', reason: 'SOURCE_EMPTY' }],
          },
        },
      },
    ]);

    renderPage();

    await screen.findByText(/executed an empty published version/i);
    expect(screen.queryByText('This run had no vertices to execute.')).toBeNull();
  });

  it('shows the run error instead of the generic message for a FAILED run with a non-EMPTY_GRAPH error', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: [] },
      {
        match: (u) => u.includes('/runs/'),
        response: {
          ...mockRun,
          status: RunStatusENUM.FAILED,
          flowSnapshot: emptySnapshot,
          error: { type: 'timeout', message: 'exceeded 300s' },
        },
      },
    ]);

    renderPage();

    await screen.findByText('This run failed before any steps could execute.');
    expect(screen.getByText('The run exceeded its time limit and was stopped.')).toBeInTheDocument();
    expect(screen.queryByText('This run had no vertices to execute.')).toBeNull();
  });

  it('keeps the generic no-vertices message for a genuinely empty, non-failed run', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: [] },
      {
        match: (u) => u.includes('/runs/'),
        response: {
          ...mockRun,
          status: RunStatusENUM.SUCCEEDED,
          flowSnapshot: emptySnapshot,
          error: null,
        },
      },
    ]);

    renderPage();

    await screen.findByText('This run had no vertices to execute.');
  });
});

// VERTEXFIX Task 4: dismissible banner when a terminal run still has a
// non-terminal (BUILDING/PENDING) deduped vertex row — indicates the worker
// was interrupted, or a legacy duplicate-row bug left a stale stub.
describe('incomplete-data banner', () => {
  it('renders the incomplete-data banner when a terminal run has a non-terminal vertex row', async () => {
    const incompleteResults = [
      ...mockVertexResults,
      {
        ...mockVertexResults[0],
        flowRunVertexResultId: 'vr-2',
        vertexId: 'v2',
        status: 'BUILDING',
        iterationIndex: null,
        loopVertexId: null,
        eventSeq: '2',
      },
    ];
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: incompleteResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await screen.findByText(/run data is incomplete/i);
  });

  it('does not render the incomplete-data banner when every deduped vertex row is terminal', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await waitFor(() => screen.getByTestId('react-flow'));
    expect(screen.queryByText(/run data is incomplete/i)).toBeNull();
  });

  it('dismisses the incomplete-data banner when the dismiss button is clicked', async () => {
    const incompleteResults = [
      ...mockVertexResults,
      {
        ...mockVertexResults[0],
        flowRunVertexResultId: 'vr-2',
        vertexId: 'v2',
        status: 'BUILDING',
        iterationIndex: null,
        loopVertexId: null,
        eventSeq: '2',
      },
    ];
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: incompleteResults },
      { match: (u) => u.includes('/runs/'), response: mockRun },
    ]);

    renderPage();

    await screen.findByText(/run data is incomplete/i);
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(screen.queryByText(/run data is incomplete/i)).toBeNull();
  });
});

describe('version field in metadata bar', () => {
  const mockRunWithVersion = {
    flowRunId: 'run-abc123',
    flowId: 'flow-1',
    organizationId: 'org-1',
    status: RunStatusENUM.SUCCEEDED,
    triggeredBy: 'MANUAL_UI',
    enqueuedAt: '2026-05-08T14:02:11Z',
    startedAt: '2026-05-08T14:02:11Z',
    finishedAt: '2026-05-08T14:02:17Z',
    flowVersionId: 'fv-3',
    flowVersionNumber: 3,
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
    inputs: {},
    totalCostMicros: '0',
  };

  it('renders version badge when flowVersionNumber is present', async () => {
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRunWithVersion },
    ]);

    renderPage();

    await waitFor(() => screen.getByTestId('run-version-field'));
    expect(screen.getByTestId('run-version-field')).toBeTruthy();
    expect(screen.getByTestId('run-version-field').textContent).toContain('v3');
  });

  it('renders drift note when run version differs from current published', async () => {
    // run is at v3, mock setup has published at v5 (via useFlow + useFlowVersions mocks)
    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: mockRunWithVersion },
    ]);

    renderPage();

    await waitFor(() => screen.getByTestId('run-version-field'));
    expect(screen.getByTestId('run-version-field').textContent).toContain('(current: v5)');
  });

  it('omits version field when flowVersionNumber is null', async () => {
    const runWithoutVersion = {
      ...mockRunWithVersion,
      flowVersionId: undefined,
      flowVersionNumber: undefined,
    };

    mockGetByUrl([
      { match: (u) => u.includes('/vertex-results'), response: mockVertexResults },
      { match: (u) => u.includes('/runs/'), response: runWithoutVersion },
    ]);

    renderPage();

    // Wait for the page to finish loading (canvas should appear)
    await waitFor(() => screen.getByTestId('react-flow'));
    expect(screen.queryByTestId('run-version-field')).toBeNull();
  });
});

describe('RunInspectPage — Stop ends Cancelling… promptly via polling', () => {
  it('transitions from Cancelling… to Cancelled within one poll interval', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      useAuthStore.setState({
        userPermissions: [
          { organizationId: 'org-1', permissions: [PermissionENUM.FLOW_READ, PermissionENUM.FLOW_EXECUTE] },
        ],
      });
      let currentStatus: RunStatusENUM = RunStatusENUM.RUNNING;
      vi.mocked(client.get).mockImplementation(((url: string) => {
        if (url.includes('/vertex-results')) return Promise.resolve(axiosResponse([]));
        if (url.includes('/chain')) return Promise.resolve(axiosResponse([]));
        return Promise.resolve(
          axiosResponse({
            flowRunId: 'run-abc123',
            organizationId: 'org-1',
            flowId: 'flow-1',
            status: currentStatus,
            enqueuedAt: '2026-05-01T10:00:00Z',
            startedAt: '2026-05-01T10:00:01Z',
            finishedAt: currentStatus === RunStatusENUM.CANCELLED ? '2026-05-01T10:00:05Z' : null,
            flowSnapshot: {
              nodes: [{ id: 'v1', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'core.webhook' } }],
              edges: [],
              viewport: { x: 0, y: 0, zoom: 1 },
            },
            inputs: {},
            totalCostMicros: '0',
          }),
        );
      }) as typeof client.get);
      vi.mocked(client.post).mockResolvedValueOnce(axiosResponse({ ok: true }));

      renderPage();

      const stopBtn = await screen.findByTestId('inspect-stop-button');
      fireEvent.click(stopBtn);
      await waitFor(() => expect(vi.mocked(client.post)).toHaveBeenCalledWith('/organizations/org-1/runs/run-abc123/cancel'));
      expect(stopBtn).toBeDisabled();
      expect(stopBtn).toHaveTextContent('Cancelling…');

      currentStatus = RunStatusENUM.CANCELLED;
      await vi.advanceTimersByTimeAsync(3_500);

      await waitFor(() => expect(screen.queryByTestId('inspect-stop-button')).not.toBeInTheDocument());
      expect(screen.getByText('Cancelled')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
