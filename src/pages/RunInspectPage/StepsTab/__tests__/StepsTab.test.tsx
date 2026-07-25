import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { StepsTab } from '../../StepsTab';
import type { StepsTraceResult } from '@/api/runs/useRunStepsTrace';

// ---------------------------------------------------------------------------
// Mock useRunStepsTrace
// ---------------------------------------------------------------------------

vi.mock('@/api/runs/useRunStepsTrace', () => ({
  useRunStepsTrace: vi.fn(),
}));

// Mock fetchEventSource (useRunEvents is called internally but won't actually
// open connections because useRunStepsTrace is fully mocked above)
vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn(() => new Promise(() => {})),
}));

import { useRunStepsTrace } from '@/api/runs/useRunStepsTrace';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

function mockTrace(overrides: Partial<StepsTraceResult> = {}): StepsTraceResult {
  return {
    blocks: [],
    status: 'live',
    malformedLineCount: 0,
    showAllVertices: false,
    toggleShowAll: vi.fn(),
    ...overrides,
  };
}

function makeTextBlock(text = 'hello', vertexId = 'agent-1'): VertexContentBlockEvent {
  return {
    type: 'vertex-content-block',
    category: 'content',
    runId: 'run-1',
    vertexId,
    ts: '2026-05-23T21:14:32.001Z',
    block: { type: 'text-delta', text },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('StepsTab', () => {
  const Wrapper = makeWrapper();

  it('renders empty state when no blocks (live run, no blocks yet)', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'live' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/no steps yet/i)).toBeInTheDocument();
    expect(screen.getByText(/no content blocks emitted by this run yet/i)).toBeInTheDocument();
  });

  it('renders the unavailable state for finished runs without a step-trace artifact', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'unavailable' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/no steps yet/i)).toBeInTheDocument();
    expect(screen.getByText(/step trace unavailable for this run/i)).toBeInTheDocument();
  });

  it('renders loading state', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'loading' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/loading step trace/i)).toBeInTheDocument();
  });

  it('renders error state', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'error' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/could not fetch the step trace/i)).toBeInTheDocument();
  });

  it('renders blocks via the registry for first-class types', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: [makeTextBlock('hello world')], status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    // TextDeltaRenderer renders the text
    expect(screen.getByText('hello world')).toBeInTheDocument();
  });

  it('renders Unknown hint fallback for unregistered custom hints', () => {
    const customBlock: VertexContentBlockEvent = {
      type: 'vertex-content-block',
      category: 'content',
      runId: 'run-1',
      vertexId: 'agent-1',
      ts: '2026-05-23T21:14:32.001Z',
      block: {
        type: 'custom',
        rendererHint: 'memory/retrieval-summary',
        payload: { count: 3 },
      },
    };
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: [customBlock], status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    // UnknownHintFallback renders "Unknown block: <hint>"
    expect(screen.getByText(/unknown block.*memory\/retrieval-summary/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy json/i })).toBeInTheDocument();
  });

  it('shows streaming indicator when status is live and blocks exist', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: [makeTextBlock('streaming text')], status: 'live' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getAllByText(/streaming/i).length).toBeGreaterThan(0);
  });

  it('filter pill shows selected vertex name; toggle calls toggleShowAll', () => {
    const toggleShowAll = vi.fn();
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({
        blocks: [makeTextBlock('t', 'agent-1')],
        status: 'replay',
        showAllVertices: false,
        toggleShowAll,
      }),
    );

    render(
      <StepsTab orgId="org" flowRunId="r" selectedVertexId="agent-1" />,
      { wrapper: Wrapper },
    );

    // The filter pill text includes the vertex id and count
    expect(screen.getByText(/filtered to.*agent-1/i)).toBeInTheDocument();

    // Click the toggle button
    fireEvent.click(screen.getByRole('button', { name: /show all vertices/i }));
    expect(toggleShowAll).toHaveBeenCalledOnce();
  });

  it('filter pill shows allSummary when showAllVertices is true', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({
        blocks: [makeTextBlock('t', 'agent-1'), makeTextBlock('t2', 'agent-2')],
        status: 'replay',
        showAllVertices: true,
        toggleShowAll: vi.fn(),
      }),
    );

    render(
      <StepsTab orgId="org" flowRunId="r" selectedVertexId="agent-1" />,
      { wrapper: Wrapper },
    );

    expect(screen.getByText(/all vertices.*2 blocks/i)).toBeInTheDocument();
  });

  it('hard-caps the rendered blocks to the LAST N and shows a truncation notice (W27c, WEB-BUG-013)', () => {
    // 250 blocks > MAX_RENDERED_BLOCKS (200): only the LAST 200 render (the
    // tail — final answer / terminal error — is the most important part of a
    // long agent run) and a "showing last N of M" notice appears, so a huge
    // trace can't lock the tab AND the ending is never hidden.
    const many = Array.from({ length: 250 }, (_, i) => makeTextBlock(`line ${i}`, 'agent-1'));
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: many, status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    // Truncation notice present, citing both shown (200) and total (250).
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent(/200/);
    expect(notice).toHaveTextContent(/250/);

    // Only the LAST 200 lines rendered; the tail (index 249, the terminal
    // block) is in, the head (index 0-49) is out.
    expect(screen.getByText('line 249')).toBeInTheDocument();
    expect(screen.getByText('line 50')).toBeInTheDocument();
    expect(screen.queryByText('line 49')).not.toBeInTheDocument();
    expect(screen.queryByText('line 0')).not.toBeInTheDocument();
  });

  it('renders all blocks and no truncation notice when at or below the cap', () => {
    const some = Array.from({ length: 5 }, (_, i) => makeTextBlock(`b ${i}`, 'agent-1'));
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: some, status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('b 4')).toBeInTheDocument();
  });

  it('shows malformed-line warning when malformedLineCount > 0', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({
        blocks: [makeTextBlock('partial')],
        status: 'replay',
        malformedLineCount: 3,
      }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByRole('alert')).toHaveTextContent(/3 blocks could not be parsed/i);
  });
});
